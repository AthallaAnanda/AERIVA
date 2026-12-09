"""Forecast context ACL: Open-Meteo hourly payloads translated to UTC readings."""
import asyncio
from collections import OrderedDict
from datetime import UTC, datetime, timedelta
from math import isfinite
from time import monotonic

import httpx

from .environment import ForecastSlot, INDICATORS, IndicatorReading

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WEATHER = ("temperature", "apparent_temperature", "precipitation_probability", "uv_index")
PLANNING_WEATHER = (*WEATHER, "rain", "showers", "relative_humidity", "weather_code")
PLANNING_AIR = ("us_aqi", "pm2_5")
NAMES = {"temperature": "temperature_2m", "relative_humidity": "relative_humidity_2m"}
UNITS = {"rain_amount": "mm", "relative_humidity": "%", "weather_code": "WMO", "pm2_5": "µg/m³"}
GRAIN = timedelta(hours=1)


class OpenMeteo:
    def __init__(self, client):
        self.client = client
        self.cache = OrderedDict()

    async def read(self, url, fields, point, start_date, end_date):
        key = (url, fields, point, start_date, end_date)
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
                                value >= 0 and (field not in ("precipitation_probability", "relative_humidity") or value <= 100)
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

    async def slots(self, point, period, *, planning=False, historical=False):
        start_day = period.start.date().isoformat()
        # Rain is recorded at the END of the accumulation hour, including 00:00 on the next day.
        last_start = (period.end - timedelta(microseconds=1)).replace(minute=0, second=0, microsecond=0)
        end_day = last_start.date().isoformat()
        weather_end = (last_start + GRAIN).date().isoformat() if planning else end_day

        async def bounded_read(url, fields, through):
            try:
                async with asyncio.timeout(8):
                    return await self.read(url, fields, point, start_day, through)
            except TimeoutError:
                return {}, None

        if historical:
            weather = await bounded_read(ARCHIVE_URL, ("apparent_temperature", "rain"), weather_end)
            air = {}, None
        else:
            weather, air = await asyncio.gather(
                bounded_read(WEATHER_URL, PLANNING_WEATHER if planning else WEATHER, weather_end),
                bounded_read(AIR_URL, PLANNING_AIR if planning else ("us_aqi",), end_day),
            )
        instant = period.start.replace(minute=0, second=0, microsecond=0)
        slots = []
        while instant < period.end:
            readings = []
            for fields, (rows, fetched), source in (
                ((*WEATHER, "rain_amount", "relative_humidity", "weather_code") if planning else WEATHER,
                  weather, "Open-Meteo Historical Weather" if historical else "Open-Meteo Weather"),
                (PLANNING_AIR if planning else ("us_aqi",), air,
                 "Open-Meteo / CAMS Air Quality" if planning else "Open-Meteo Air Quality"),
            ):
                for field in fields:
                    # Keep legacy contract alignment unchanged. Planning also aligns preceding-hour probability.
                    sample_at = instant + GRAIN if planning and field in ("rain_amount", "precipitation_probability") else instant
                    sample = rows.get(sample_at, {})
                    value = sample.get(field)
                    if field == "rain_amount" and "rain" in sample and "showers" in sample:
                        value = sample["rain"] + sample["showers"]
                    if field == "rain_amount" and historical:
                        value = sample.get("rain")
                    unit = INDICATORS[field][0] if field in INDICATORS else UNITS.get(field, "°C")
                    readings.append(IndicatorReading(field, value, unit, "available" if value is not None else
                                                     "unavailable", source if value is not None else None,
                                                     fetched if value is not None else None))
            start, end = ((instant, instant + GRAIN) if planning else
                          (max(instant, period.start), min(instant + GRAIN, period.end)))
            slots.append(ForecastSlot(start, end, readings))
            instant += GRAIN
        return slots
