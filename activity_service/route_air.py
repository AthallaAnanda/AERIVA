"""Fetch coarse CAMS cells, never ordered GPS points, for post-activity review."""
import asyncio
from collections import OrderedDict, defaultdict
from datetime import UTC, datetime, timedelta
from math import isfinite
from time import monotonic
from typing import Annotated

import httpx
from fastapi import HTTPException, Request
from pydantic import Field

URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
BLOCK = 3 * 3600000
MAX_CELLS = 32


def install_route_air(app, owner_type, decode, body_model, enabled, clock=lambda: datetime.now(UTC)):
    class Cell(body_model):
        row: Annotated[int, Field(ge=0, le=450)]
        col: Annotated[int, Field(ge=0, le=899)]
        at: Annotated[int, Field(ge=0, le=4_134_000_000_000, multiple_of=BLOCK)]

    class Cells(body_model):
        cells: list[Cell] = Field(min_length=1, max_length=MAX_CELLS)

    cache = OrderedDict()
    budgets = OrderedDict()
    available = asyncio.Semaphore(3)

    def read_values(series, key, index):
        values = series.get(key)
        value = values[index] if isinstance(values, list) and index < len(values) else None
        return value if type(value) in (int, float) and isfinite(value) and 0 <= value <= (1000 if key == "us_aqi" else 5000) else None

    async def query(http, date, coords):
        rows = sorted(coords)
        params = {
            "latitude": ",".join(f"{row * 0.4 - 90:.1f}" for row, _ in rows),
            "longitude": ",".join(f"{col * 0.4 - 180:.1f}" for _, col in rows),
            "start_date": date, "end_date": date, "timezone": "GMT", "timeformat": "unixtime",
            "hourly": "us_aqi,pm2_5", "domains": "cams_global", "cell_selection": "nearest",
        }
        try:
            async with asyncio.timeout(7):
                async with available:
                    response = await http.get(URL, params=params)
                response.raise_for_status()
                data = response.json()
            groups = data if isinstance(data, list) else [data]
            if len(groups) != len(rows):
                return
            for index, ((row, col), group) in enumerate(zip(rows, groups, strict=True)):
                if not isinstance(group, dict) or (len(groups) > 1 and group.get("location_id", 0) != index):
                    continue
                # Reject an unexpected location rather than associating a result with the wrong cell.
                lat, lon = group.get("latitude"), group.get("longitude")
                if type(lat) not in (int, float) or type(lon) not in (int, float) or not (abs(lat - (row * 0.4 - 90)) <= 0.21
                        and abs((lon - (col * 0.4 - 180) + 180) % 360 - 180) <= 0.21):
                    continue
                series = group.get("hourly")
                times = series.get("time") if isinstance(series, dict) else None
                units = group.get("hourly_units")
                if not isinstance(times, list) or len(times) > 24 or not isinstance(units, dict) or units.get("time") != "unixtime":
                    continue
                allowed_day = datetime.fromisoformat(date).replace(tzinfo=UTC)
                start = int(allowed_day.timestamp()) * 1000
                expiry = monotonic() + 3600
                for i, sec in enumerate(times):
                    if type(sec) is not int or sec * 1000 % BLOCK or not start <= sec * 1000 < start + 86400000:
                        continue
                    key = row, col, sec * 1000
                    aq = read_values(series, "us_aqi", i) if units.get("us_aqi") == "USAQI" else None
                    pm = read_values(series, "pm2_5", i) if units.get("pm2_5") in ("μg/m³", "µg/m³") else None
                    cache[key] = (expiry, aq, pm)
                    cache.move_to_end(key)
            while len(cache) > 4096:
                cache.popitem(last=False)
        except (httpx.HTTPError, TimeoutError, ValueError):
            return

    @app.post("/api/v1/route-air")
    async def route_air(request: Request, owner: owner_type):
        if not enabled:
            raise HTTPException(503, "Route air source is not configured.")
        data = await decode(request, Cells)
        now = clock()
        keys = sorted({(item.row, item.col, item.at) for item in data.cells})
        now_slot = int(now.timestamp() * 1000) // BLOCK * BLOCK
        earliest = int((now - timedelta(days=90)).timestamp() * 1000)
        last_minute = [instant for instant in budgets.get(owner, ()) if monotonic() - instant < 60]
        if len(last_minute) >= 4:
            raise HTTPException(429, "Try again in a minute.", {"Retry-After": "60"})
        budgets[owner] = [*last_minute, monotonic()]
        budgets.move_to_end(owner)
        if len(budgets) > 2048:
            budgets.popitem(last=False)
        incoming = defaultdict(set)
        for row, col, at in keys:
            key = row, col, at
            if earliest <= at <= now_slot and (key not in cache or cache[key][0] <= monotonic()):
                incoming[datetime.fromtimestamp(at / 1000, UTC).date().isoformat()].add((row, col))
        if len(incoming) > 4:
            raise HTTPException(422, "Requests must cover at most four UTC dates.")
        await asyncio.gather(*(query(request.app.state.http, date, slots) for date, slots in incoming.items()))
        output = []
        for row, col, at in keys:
            cached = cache.get((row, col, at))
            if earliest <= at <= now_slot and cached and cached[0] > monotonic():
                output.append({"row": row, "col": col, "at": at, "aq": cached[1], "pm25": cached[2]})
        return {"source": "cams_global", "resolution_hours": 3, "checked_at": now.isoformat(), "readings": output}
