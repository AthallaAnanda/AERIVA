"""Mobile-facing, read-only AERIVA integration API. Run outside the STB."""
import asyncio
from contextlib import asynccontextmanager
from datetime import timedelta
from os import getenv
from typing import Annotated, Literal

import httpx
from fastapi import Depends, FastAPI, HTTPException, Path, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from app.platform import ISODateTime
from integration.preview import Partners, valid_point

EVENTS = "/api/public/events"
FACILITIES = "/api/public/facilities"
ASSESSMENT = "/api/v1/environment/assessment"

EventID = Annotated[int, Path(gt=0)]
FacilityID = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{1,80}$")]
Lat = Annotated[float | None, Query(ge=-90, le=90)]
Lon = Annotated[float | None, Query(ge=-180, le=180)]


class Event(BaseModel):
    id: int
    title: str
    status: Literal["published"]
    category: str | None = None
    description: str | None = None
    event_format: Literal["in_person", "online"] | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    location: str | None = None
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)
    venue_type: str | None = None
    poster_file: str | None = None
    poster_url: str | None = None

    def model_post_init(self, __context):
        if self.poster_file and not self.poster_url:
            base = getenv("LOCALLOOP_BASE_URL", "").rstrip("/")
            if base.startswith("https://"):
                self.poster_url = f"{base}/api/events/{self.id}/poster"


class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Facility(BaseModel):
    id: str
    name: str
    type: str
    address: str
    location: Location | None
    status: Literal["open", "closed"]
    updated_at: AwareDatetime


class Slot(BaseModel):
    start: AwareDatetime
    end: AwareDatetime
    status: Literal["available", "full", "closed"]
    unit_id: str
    remaining_capacity: int | None = None


class Events(BaseModel):
    items: list[Event]


class Facilities(BaseModel):
    items: list[Facility]
    next_cursor: str | None


class Availability(BaseModel):
    facility_id: str
    slots: list[Slot]
    updated_at: AwareDatetime


class EventFilters(BaseModel):
    q: str | None = Field(None, max_length=100)
    category: str | None = Field(None, max_length=64)
    event_format: Literal["in_person", "online"] | None = None
    location: str | None = Field(None, max_length=100)
    starts_from: ISODateTime | None = None
    starts_before: ISODateTime | None = None


class FacilityFilters(BaseModel):
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    radius_km: float | None = Field(None, gt=0, le=20040)
    city: str | None = Field(None, min_length=1, max_length=100)
    type: str | None = Field(None, min_length=1, max_length=40)
    limit: int | None = Field(None, ge=1, le=100)
    cursor: str | None = Field(None, min_length=1, max_length=80)


def coordinate_pair(lat, lon):
    if (lat is None) != (lon is None):
        raise HTTPException(422, "Sertakan lat dan lon berpasangan.")


def time_window(start, end, max_days=None):
    if start is None and end is None:
        return None
    if (start is None or end is None or start >= end
            or (max_days is not None and end - start > timedelta(days=max_days))):
        raise HTTPException(422, "Rentang waktu tidak valid.")
    return {"start": start.isoformat(), "end": end.isoformat()}


def event_window(event, max_days=None):
    if (event.starts_at and event.ends_at and event.starts_at < event.ends_at
            and (max_days is None or event.ends_at - event.starts_at <= timedelta(days=max_days))):
        return time_window(event.starts_at, event.ends_at)
    return None


async def source(client, service, path, schema, params=None, identity=None):
    response = await client.get(service, path, params)
    if response["status"] != "available":
        return response
    try:
        data = schema.model_validate(response["data"])
        if identity is None or getattr(data, identity[0]) == identity[1]:
            return {"status": "available", "data": data.model_dump(mode="json", exclude_unset=True)}
    except ValidationError:
        pass
    return {"status": "unavailable", "http_status": 502}


async def event_detail(client, event_id):
    return await source(client, "LOCALLOOP", f"{EVENTS}/{event_id}", Event, identity=("id", event_id))


async def facility_detail(client, facility_id):
    return await source(client, "COURTSLOT", f"{FACILITIES}/{facility_id}", Facility, identity=("id", facility_id))


async def availability(client, facility_id, window):
    return await source(client, "COURTSLOT", f"{FACILITIES}/{facility_id}/availability",
                        Availability, window, ("facility_id", facility_id))


async def assessment(client, window, lat, lon):
    if window is None:
        return {"status": "time_required"}
    if not valid_point(lat, lon):
        return {"status": "location_required"}
    return await client.get("AERIVA", ASSESSMENT, dict(window, lat=lat, lon=lon))


def create_app(transport=None):
    @asynccontextmanager
    async def lifespan(app):
        async with httpx.AsyncClient(transport=transport, follow_redirects=False, trust_env=False,
                                     limits=httpx.Limits(max_connections=20)) as http:
            app.state.http = http
            yield

    app = FastAPI(title="AERIVA Integration API", lifespan=lifespan)

    @app.middleware("http")
    async def no_store(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    origins = [origin for part in getenv("INTEGRATION_CORS_ORIGINS", "").split(",")
               if (origin := part.strip()).startswith(("http://", "https://"))]
    if origins:
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET"],
                           allow_headers=["Authorization"])

    bearer = HTTPBearer(auto_error=False)

    async def authenticated(request: Request, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        denied = HTTPException(401, "Masuk dengan akun AERIVA.", headers={"WWW-Authenticate": "Bearer"})
        if auth is None:
            raise denied
        client = Partners(request.app.state.http, aeriva_bearer=auth.credentials)
        identity = await client.get("AERIVA", "/api/v1/auth/me")
        if identity.get("http_status") in (401, 403):
            raise denied
        if identity["status"] != "available" or type(identity["data"].get("id")) is not int:
            raise HTTPException(503, "Login AERIVA belum bisa diverifikasi.")
        return client

    Client = Annotated[Partners, Depends(authenticated)]

    @app.get("/api/health")
    async def health():
        return {"status": "ok"}

    @app.get("/api/events")
    async def events(client: Client, filters: Annotated[EventFilters, Query()]):
        if filters.starts_from and filters.starts_before:
            time_window(filters.starts_from, filters.starts_before)
        return await source(client, "LOCALLOOP", EVENTS, Events, filters.model_dump(mode="json", exclude_none=True))

    @app.get("/api/events/{event_id}")
    async def event(event_id: EventID, client: Client):
        return await event_detail(client, event_id)

    @app.get("/api/facilities")
    async def facilities(client: Client, filters: Annotated[FacilityFilters, Query()]):
        coordinate_pair(filters.lat, filters.lon)
        if filters.radius_km is not None and filters.lat is None:
            raise HTTPException(422, "Radius memerlukan koordinat.")
        return await source(client, "COURTSLOT", FACILITIES, Facilities, filters.model_dump(exclude_none=True))

    @app.get("/api/facilities/{facility_id}")
    async def facility(facility_id: FacilityID, client: Client):
        return await facility_detail(client, facility_id)

    @app.get("/api/facilities/{facility_id}/availability")
    async def facility_availability(facility_id: FacilityID, start: ISODateTime, end: ISODateTime, client: Client):
        result = await availability(client, facility_id, time_window(start, end, 14))
        return {**result, "is_reservation_confirmation": False}

    @app.get("/api/event-outlook")
    async def event_outlook(event_id: Annotated[int, Query(gt=0)], client: Client,
                            lat: Lat = None, lon: Lon = None):
        coordinate_pair(lat, lon)
        event = await event_detail(client, event_id)
        if event["status"] != "available":
            return {"event": event, "environment": {"status": "not_applicable"}}
        data = Event.model_validate(event["data"])
        if data.event_format == "online":
            return {"event": event, "environment": {"status": "not_applicable"}}
        if lat is None:
            lat, lon = data.latitude, data.longitude
        return {"event": event, "environment": await assessment(client, event_window(data), lat, lon)}

    @app.get("/api/visit-preview")
    async def visit_preview(facility_id: Annotated[str, Query(pattern=r"^[A-Za-z0-9_-]{1,80}$")],
                            client: Client, event_id: Annotated[int | None, Query(gt=0)] = None,
                            start: ISODateTime | None = None, end: ISODateTime | None = None,
                            lat: Lat = None, lon: Lon = None):
        coordinate_pair(lat, lon)
        window = time_window(start, end, 14)
        facility_task = facility_detail(client, facility_id)
        if event_id is None:
            facility, event = await facility_task, {"status": "not_applicable"}
        else:
            facility, event = await asyncio.gather(facility_task, event_detail(client, event_id))
        if window is None and event["status"] == "available":
            window = event_window(Event.model_validate(event["data"]), max_days=14)
        if lat is None and facility["status"] == "available":
            point = facility["data"].get("location") or {}
            lat, lon = point.get("lat"), point.get("lon")
        if window is None:
            slots = {"status": "time_required"}
            environment = await assessment(client, None, lat, lon)
        else:
            slots, environment = await asyncio.gather(availability(client, facility_id, window),
                                                       assessment(client, window, lat, lon))
        return {"event": event, "facility": facility, "availability": slots, "environment": environment,
                "is_reservation_confirmation": False}

    return app


app = create_app()
