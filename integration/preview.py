"""Read-only visit/event preview. Run on a laptop or integration server, never inside the STB stack."""
import argparse
import asyncio
import json
import math
import os
from datetime import datetime
from time import monotonic
from urllib.parse import urlsplit

import httpx


class Partners:
    def __init__(self, http, aeriva_bearer=None):
        self.http = http
        self.aeriva_bearer = aeriva_bearer
        self.deadline = monotonic() + 10

    async def get(self, service, path, params=None):
        base = os.getenv(f"{service}_BASE_URL", "").rstrip("/")
        try:
            url = urlsplit(base)
            if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment or url.path:
                return {"status": "not_configured"}
        except ValueError:
            return {"status": "not_configured"}
        if service == "AERIVA" and self.aeriva_bearer:
            headers = {"Authorization": f"Bearer {self.aeriva_bearer}"}
        else:
            key = os.getenv(f"{service}_API_KEY")
            if not key:
                return {"status": "not_configured"}
            headers = {"X-API-Key": key}
        for attempt in range(2):
            remaining = self.deadline - monotonic()
            if remaining <= 0:
                break
            try:
                async with asyncio.timeout(min(remaining, 5)):
                    response = await self.http.get(base + path, params=params, headers=headers)
                if response.status_code in (502, 503, 504) and not response.headers.get("Retry-After") and not attempt:
                    continue
                if response.status_code == 200:
                    data = response.json()
                    if isinstance(data, dict):
                        return {"status": "available", "data": data}
                    break
                result = {"status": "unavailable", "http_status": response.status_code}
                retry_after = response.headers.get("Retry-After", "")
                if len(retry_after) <= 10 and retry_after.isascii() and retry_after.isdecimal():
                    result["retry_after"] = retry_after
                return result
            except (TimeoutError, httpx.TransportError):
                continue
            except httpx.InvalidURL:
                return {"status": "not_configured"}
            except ValueError:
                break
        return {"status": "unavailable"}


def valid_point(lat, lon):
    return (type(lat) in (int, float) and type(lon) in (int, float)
            and math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180)


def period(start, end):
    try:
        a, b = datetime.fromisoformat(start), datetime.fromisoformat(end)
        if a.utcoffset() is not None and b.utcoffset() is not None and a < b:
            return {"start": start, "end": end}
    except (TypeError, ValueError):
        pass
    return None


async def preview(client, args):
    facility_path = "/api/public/facilities/" + args.facility_id
    event, facility = await asyncio.gather(
        client.get("LOCALLOOP", f"/api/public/events/{args.event_id}"),
        client.get("COURTSLOT", facility_path),
    )
    event_data, facility_data = event.get("data", {}), facility.get("data", {})
    timeframe = period(args.start, args.end) or period(event_data.get("starts_at"), event_data.get("ends_at"))
    result = {"event": event, "facility": facility, "availability": {"status": "time_required"},
              "environment": {"status": "time_required"}, "is_reservation_confirmation": False}
    if timeframe is None:
        return result
    lat, lon = args.lat, args.lon
    if lat is None:
        lat, lon = event_data.get("latitude"), event_data.get("longitude")
    result["environment"] = {"status": "location_required"}

    async def availability():
        result["availability"] = await client.get("COURTSLOT", facility_path + "/availability", timeframe)

    async def environment():
        if event_data.get("event_format") == "online":
            result["environment"] = {"status": "not_applicable"}
        elif valid_point(lat, lon):
            result["environment"] = await client.get(
                "AERIVA", "/api/v1/environment/assessment", dict(timeframe, lat=lat, lon=lon))
    await asyncio.gather(availability(), environment())
    return result


async def main(args):
    async with httpx.AsyncClient(timeout=4.5, follow_redirects=False) as http:
        print(json.dumps(await preview(Partners(http), args), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("event_id", type=int)
    parser.add_argument("facility_id")
    for name in ("start", "end"):
        parser.add_argument(f"--{name}")
    for name in ("lat", "lon"):
        parser.add_argument(f"--{name}", type=float)
    args = parser.parse_args()
    if args.event_id <= 0 or not (1 <= len(args.facility_id) <= 80 and args.facility_id.isascii()
                                  and args.facility_id.replace("-", "").replace("_", "").isalnum()):
        parser.error("ID acara atau fasilitas tidak valid.")
    if (args.start is not None or args.end is not None) and period(args.start, args.end) is None:
        parser.error("Sertakan start dan end ISO 8601 berzona.")
    if (args.lat is not None or args.lon is not None) and not valid_point(args.lat, args.lon):
        parser.error("Sertakan lat dan lon WGS84 yang valid.")
    asyncio.run(main(args))
