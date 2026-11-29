"""Read-only integration API. Run outside the STB and keep partner keys server-side."""
from contextlib import asynccontextmanager
from datetime import datetime

import httpx
from fastapi import FastAPI, HTTPException, Query, Request

from .preview import Partners, valid_point


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=4.5, follow_redirects=False) as client:
        app.state.http = client
        yield


app = FastAPI(title="AERIVA integration", lifespan=lifespan)


async def partner(request: Request, name: str, path: str, params: dict):
    result = await Partners(request.app.state.http).get(name, path, params)
    if result['status'] == 'not_configured':
        raise HTTPException(status_code=503, detail={'code': 'PARTNER_NOT_CONFIGURED', 'service': name})
    if result['status'] != 'available':
        status = result.get('http_status')
        if status == 404:
            raise HTTPException(status_code=404, detail={'code': 'NOT_FOUND', 'service': name})
        raise HTTPException(status_code=503, detail={'code': 'PARTNER_UNAVAILABLE', 'service': name})
    return result['data']


@app.get('/api/events')
async def events(request: Request, q: str | None = Query(None, max_length=100),
                 category: str | None = Query(None, max_length=64),
                 event_format: str | None = Query(None, pattern='^(in_person|online)$'),
                 location: str | None = Query(None, max_length=100)):
    params = {k: v for k, v in {'q': q, 'category': category, 'event_format': event_format, 'location': location}.items() if v is not None}
    return await partner(request, 'LOCALLOOP', '/api/public/events', params)


@app.get('/api/events/{event_id}')
async def event(request: Request, event_id: int):
    if event_id <= 0:
        raise HTTPException(status_code=422, detail='Invalid event ID')
    return await partner(request, 'LOCALLOOP', f'/api/public/events/{event_id}', {})


@app.get('/api/places')
async def places(request: Request, city: str | None = None, type: str | None = None,
                 lat: float | None = None, lon: float | None = None,
                 radius_km: float | None = Query(None, gt=0),
                 limit: int = Query(20, ge=1, le=100), cursor: str | None = None):
    if (lat is not None or lon is not None) and not valid_point(lat, lon):
        raise HTTPException(status_code=422, detail='Latitude and longitude must be provided together')
    if radius_km is not None and lat is None:
        raise HTTPException(status_code=422, detail='Radius requires coordinates')
    params = {k: v for k, v in {'city': city, 'type': type, 'lat': lat, 'lon': lon,
                                'radius_km': radius_km, 'limit': limit, 'cursor': cursor}.items() if v is not None}
    return await partner(request, 'COURTSLOT', '/api/public/facilities', params)


def facility_path(facility_id: str):
    if not (1 <= len(facility_id) <= 80 and facility_id.isascii()
            and facility_id.replace('-', '').replace('_', '').isalnum()):
        raise HTTPException(status_code=422, detail='Invalid facility ID')
    return '/api/public/facilities/' + facility_id


@app.get('/api/places/{facility_id}')
async def place(request: Request, facility_id: str):
    return await partner(request, 'COURTSLOT', facility_path(facility_id), {})


@app.get('/api/places/{facility_id}/availability')
async def availability(request: Request, facility_id: str, start: datetime, end: datetime):
    if start.utcoffset() is None or end.utcoffset() is None or start >= end:
        raise HTTPException(status_code=422, detail='A valid time range with timezone is required')
    return await partner(request, 'COURTSLOT', facility_path(facility_id) + '/availability',
                         {'start': start.isoformat(), 'end': end.isoformat()})
