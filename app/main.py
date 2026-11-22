import asyncio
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


def create_app(forecast=None, clock=lambda: datetime.now(UTC), warning_provider=None):
    db = Database(environ.get("DATABASE_PATH", "./data/service.sqlite"))
    app, _, user, login, member_or_partner = platform("AERIVA Core API", db)

    @asynccontextmanager
    async def lifespan(_):
        db.initialize()
        async with httpx.AsyncClient(timeout=3.5, limits=httpx.Limits(max_connections=12)) as client:
            app.state.forecast = forecast if forecast is not None else OpenMeteo(client)
            app.state.warnings = warning_provider if warning_provider is not None else BMKG(client)
            yield

    app.router.lifespan_context = lifespan

    @app.get("/api/health", include_in_schema=False)
    @app.get("/api/v1/health")
    def health():
        with db.transaction() as conn:
            conn.execute("SELECT 1 FROM account LIMIT 1")
        return {"status": "ok", "forecast_provider_configured": True}

    @app.post("/api/v1/auth/register", status_code=201, response_model=Account)
    def register(data: Register):
        return db.create_account(data)

    app.post("/api/v1/auth/login", response_model=Session)(login)

    @app.get("/api/v1/auth/me", response_model=Account)
    def me(account=Depends(user)):
        with db.transaction() as conn:
            return dict(conn.execute("SELECT id,name,email FROM account WHERE id=?", (account["id"],)).fetchone())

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

    partner_errors = {400: {"description": "INVALID_REQUEST"}, 401: {"description": "INVALID_API_KEY atau INVALID_TOKEN"},
                      422: {"description": "OUT_OF_FORECAST_RANGE"}, 429: {"description": "RATE_LIMITED"},
                      503: {"description": "SOURCE_UNAVAILABLE"}}

    @app.get("/api/v1/environment/assessment", dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def assessment(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> Assessment:
        result, _ = await evaluate(lat, lon, start, end)
        return result

    @app.get("/api/v1/environment/recommendations", dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def recommendations(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> ActivityTimeRecommendation:
        result, period = await evaluate(lat, lon, start, end)
        return recommend(result, period)

    @app.get("/api/v1/environment/planning-data", dependencies=[Depends(member_or_partner)], responses=partner_errors)
    async def planning_data(lat: Lat, lon: Lon, start: ISODateTime, end: ISODateTime) -> PlanningData:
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
