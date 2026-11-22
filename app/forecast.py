"""Forecast context ACL: Open-Meteo hourly payloads translated to UTC readings."""
import asyncio
from collections import OrderedDict
from datetime import UTC, datetime, timedelta
from math import isfinite
from time import monotonic

import httpx

from .environment import ForecastSlot, INDICATORS, IndicatorReading

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WEATHER = ("temperature", "apparent_temperature", "precipitation_probability", "uv_index")
NAMES = {"temperature": "temperature_2m"}
GRAIN = timedelta(hours=1)


class OpenMeteo:
    def __init__(self, client):
        self.client = client
        self.cache = OrderedDict()

    async def read(self, url, fields, point, start_date, end_date):
        key = (url, point, start_date, end_date)
        cached = self.cache.get(key)
        if cached and monotonic() - cached[0] < 300:
            self.cache.move_to_end(key)
            return cached[1:]

        params = dict(latitude=point.lat, longitude=point.lon, timezone="GMT",
                      timeformat="unixtime", start_date=start_date, end_date=end_date,
                      hourly=",".join(NAMES.get(f, f) for f in fields))
        for attempt in range(2):
            try:
                response = await self.client.get(url, params=params)
                response.raise_for_status()
                raw = response.json()["hourly"]
                rows = {}
                for i, epoch in enumerate(raw["time"]):
                    instant = datetime.fromtimestamp(epoch, UTC)
                    rows[instant] = {}
                    for field in fields:
                        series = raw.get(NAMES.get(field, field))
                        value = series[i] if isinstance(series, list) and i < len(series) else None
                        if type(value) in (int, float) and isfinite(value):
                            if field in ("temperature", "apparent_temperature") or (
                                value >= 0 and (field != "precipitation_probability" or value <= 100)
                            ):
                                rows[instant][field] = value
                fetched = datetime.now(UTC)
                if any(rows.values()):
                    self.cache[key] = (monotonic(), rows, fetched)
                    self.cache.move_to_end(key)
                    if len(self.cache) > 64:
                        self.cache.popitem(last=False)
                return rows, fetched
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code not in (502, 503, 504) or exc.response.headers.get("Retry-After"):
                    break
            except (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError):
                pass
            except (ValueError, KeyError, TypeError, OverflowError, OSError):
                break
        return {}, None

    async def slots(self, point, period):
        start_day = period.start.date().isoformat()
        end_day = (period.end - timedelta(microseconds=1)).date().isoformat()

        async def bounded_read(url, fields):
            try:
                async with asyncio.timeout(8):
                    return await self.read(url, fields, point, start_day, end_day)
            except TimeoutError:
                return {}, None

        weather, air = await asyncio.gather(bounded_read(WEATHER_URL, WEATHER), bounded_read(AIR_URL, ("us_aqi",)))
        instant = period.start.replace(minute=0, second=0, microsecond=0)
        slots = []
        while instant < period.end:
            readings = []
            for fields, (rows, fetched), source in (
                (WEATHER, weather, "Open-Meteo Weather"), (("us_aqi",), air, "Open-Meteo Air Quality"),
            ):
                for field in fields:
                    value = rows.get(instant, {}).get(field)
                    unit = INDICATORS[field][0] if field in INDICATORS else "°C"
                    readings.append(IndicatorReading(field, value, unit, "available" if value is not None else
                                                     "unavailable", source if value is not None else None,
                                                     fetched if value is not None else None))
            slots.append(ForecastSlot(max(instant, period.start), min(instant + GRAIN, period.end), readings))
            instant += GRAIN
        return slots
