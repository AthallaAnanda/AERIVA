import asyncio
import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from os import environ
from typing import Annotated

import httpx
from fastapi import Depends, Query
from pydantic import BaseModel, EmailStr

from .bmkg import BMKG
from .environment import ActivityTimeRecommendation, Assessment, ForecastPeriod, GeoPoint, assess, recommend
from .forecast import OpenMeteo
from .planning import PlanningData, to_planning_slot
from .platform import Database, Error, ISODateTime, Register, platform, window

Lat = Annotated[float, Query(ge=-90, le=90)]
Lon = Annotated[float, Query(ge=-180, le=180)]


class Account(BaseModel):
    id: int
    name: str
    email: EmailStr


class Session(BaseModel):
    access_token: str
    token_type: str
    expires_in: int


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


class UserDataWrite(BaseModel):
    revision: int
    data: dict


def documented_error(code, message, headers=None):
    return {"model": ErrorResponse, "description": message, "headers": headers or {},
            "content": {"application/json": {"example": {"error": {"code": code, "message": message}}}}}


INVALID = documented_error("INVALID_REQUEST", "Parameter atau isi request tidak valid.")
UNAVAILABLE = documented_error("SOURCE_UNAVAILABLE", "Sumber atau database sementara tidak tersedia.")
RATE_LIMITED = documented_error("RATE_LIMITED", "Terlalu banyak permintaan.", {
    "Retry-After": {"description": "Waktu tunggu sebelum mencoba lagi, dalam detik.",
                    "schema": {"type": "integer", "minimum": 1}},
})
# FastAPI omits its implicit 422 when the schema documents a 4XX fallback.
ACCOUNT_VALIDATION = {400: INVALID, 413: documented_error("INVALID_REQUEST", "Body terlalu besar."),
                      "4XX": documented_error("HTTP_ERROR", "Request tidak dapat diproses.")}


def create_app(forecast=None, clock=lambda: datetime.now(UTC), warning_provider=None):
    db = Database(environ.get("DATABASE_PATH", "./data/service.sqlite"))
    app, _, user, login, member_or_partner = platform("AERIVA Core API", db)

    @asynccontextmanager
    async def lifespan(_):
        db.initialize("""
            CREATE TABLE IF NOT EXISTS user_data (
                account_id INTEGER PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE,
                revision INTEGER NOT NULL,
                data TEXT NOT NULL
            );
        """)
        async with httpx.AsyncClient(timeout=3.5, limits=httpx.Limits(max_connections=12)) as client:
            app.state.forecast = forecast if forecast is not None else OpenMeteo(client)
            app.state.warnings = warning_provider if warning_provider is not None else BMKG(client)
            yield

    app.router.lifespan_context = lifespan

    @app.get("/api/health", include_in_schema=False)
    @app.get("/api/v1/health", tags=["Operasional"], responses={503: UNAVAILABLE})
    def health():
        with db.transaction() as conn:
            conn.execute("SELECT 1 FROM account LIMIT 1")
        return {"status": "ok", "forecast_provider_configured": True}

    @app.post("/api/v1/auth/register", status_code=201, response_model=Account, tags=["Akun"],
              responses={**ACCOUNT_VALIDATION, 409: documented_error("ACCOUNT_EXISTS", "Email sudah terdaftar."),
                         429: RATE_LIMITED, 503: UNAVAILABLE})
    def register(data: Register):
        return db.create_account(data)

    app.post("/api/v1/auth/login", response_model=Session, tags=["Akun"], responses={
        **ACCOUNT_VALIDATION, 401: documented_error("INVALID_CREDENTIALS", "Email atau kata sandi salah."),
        429: RATE_LIMITED, 503: UNAVAILABLE,
    })(login)

    @app.get("/api/v1/auth/me", response_model=Account, tags=["Akun"], responses={
        401: documented_error("INVALID_TOKEN", "Bearer token tidak valid.",
                              {"WWW-Authenticate": {"schema": {"type": "string"}, "example": "Bearer"}}),
        429: RATE_LIMITED, 503: UNAVAILABLE,
    })
    def me(account=Depends(user)):
        with db.transaction() as conn:
            return dict(conn.execute("SELECT id,name,email FROM account WHERE id=?", (account["id"],)).fetchone())

    @app.get("/api/v1/user-data", tags=["Data pengguna"])
    def get_user_data(account=Depends(user)):
        with db.transaction() as conn:
            row = conn.execute("SELECT revision,data FROM user_data WHERE account_id=?", (account["id"],)).fetchone()
        return {"revision": row["revision"], "data": json.loads(row["data"])} if row else {"revision": 0, "data": None}

    @app.put("/api/v1/user-data", tags=["Data pengguna"], responses={409: documented_error("DATA_CONFLICT", "Data berubah di perangkat lain.")})
    def put_user_data(payload: UserDataWrite, account=Depends(user)):
        if payload.revision < 0:
            raise Error(400, "INVALID_REQUEST", "Revisi tidak valid.")
        data = json.dumps(payload.data, ensure_ascii=False, separators=(",", ":"))
        if len(data.encode("utf-8")) > 200000:
            raise Error(413, "DATA_TOO_LARGE", "Data terlalu besar untuk disimpan.")
        with db.transaction(write=True) as conn:
            row = conn.execute("SELECT revision FROM user_data WHERE account_id=?", (account["id"],)).fetchone()
            revision = row["revision"] if row else 0
            if revision != payload.revision:
                raise Error(409, "DATA_CONFLICT", "Data berubah di perangkat lain; data belum ditimpa.")
            conn.execute("INSERT INTO user_data(account_id, revision, data) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET revision=excluded.revision, data=excluded.data", (account["id"], revision + 1, data))
        return {"revision": revision + 1}

    def forecast_period(start, end, now):
        start, end = window(start, end, 5)
        if start < now.replace(minute=0, second=0, microsecond=0) or end > (
            now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=5)
        ):
            raise Error(422, "OUT_OF_FORECAST_RANGE", "Gunakan jam saat ini sampai akhir hari UTC ke-5 (inklusif hari ini).")
        return ForecastPeriod(start, end)

    async def evaluate(lat, lon, start, end):
        point, period = GeoPoint(lat, lon), forecast_period(start, end, clock())
        result = assess(point, await app.state.forecast.slots(point, period), clock())
        if result.data_status == "unavailable":
            raise Error(503, "SOURCE_UNAVAILABLE", "Tidak ada indikator prakiraan yang tersedia.")
        return result, period

    partner_auth_error = documented_error("INVALID_API_KEY", "Kirim X-API-Key yang valid.")
    partner_auth_error["description"] = "API key atau Bearer token tidak valid."
    partner_errors = {400: INVALID, 401: partner_auth_error,
                      422: documented_error("OUT_OF_FORECAST_RANGE", "Rentang di luar horizon prakiraan."),
                      429: RATE_LIMITED, 503: UNAVAILABLE}

    @app.get("/api/v1/environment/assessment", tags=["API Mitra"],
             dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def assessment(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> Assessment:
        """Penilaian generik per periode. Gunakan waktu ISO 8601 berzona dan rentang `[start, end)`."""
        result, _ = await evaluate(lat, lon, start, end)
        return result

    @app.get("/api/v1/environment/recommendations", tags=["API Mitra"],
             dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def recommendations(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> ActivityTimeRecommendation:
        """Rekomendasi generik tanpa profil; memerlukan minimal dua periode dengan data lengkap."""
        result, period = await evaluate(lat, lon, start, end)
        return recommend(result, period)

    @app.get("/api/v1/environment/planning-data", tags=["Perencanaan Aplikasi"],
             dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def planning_data(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> PlanningData:
        """Snapshot netral untuk aplikasi. Sumber prakiraan dan BMKG yang gagal ditandai terpisah."""
        now, point = clock(), GeoPoint(lat, lon)
        period = forecast_period(start, end, now)
        slots, (warning_status, warnings) = await asyncio.gather(
            app.state.forecast.slots(point, period, planning=True),
            app.state.warnings.warnings(point, period, now),
        )
        periods = [to_planning_slot(slot) for slot in slots]
        return PlanningData(point, clock(), "UTC", "B" if any(p.levels["rain"] is not None for p in periods) else None,
                            60, warning_status, warnings, periods)

    return app
