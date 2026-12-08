"""Check the read-only integration contracts from outside the STB."""
import asyncio
import json
import re
from datetime import datetime, timedelta, timezone

import httpx

from integration.preview import Partners


async def check(client, report, service, path, fields, params=None):
    try:
        result = await client.get(service, path, params)
    except (ValueError, httpx.InvalidURL):
        result = {"status": "not_configured"}
    entry = {"service": service, "endpoint": path, "status": result["status"]}
    if "http_status" in result:
        entry["http_status"] = result["http_status"]
    data = result.get("data")
    if data is not None:
        entry["fields"] = [name for name in fields if name in data]
        if len(entry["fields"]) != len(fields):
            entry["status"] = "invalid_shape"
    report.append(entry)
    return data if entry["status"] == "available" else None


async def catalog(client, report, service, path, sample_fields, window):
    fields = ("items", "next_cursor") if service == "COURTSLOT" else ("items",)
    data = await check(client, report, service, path, fields)
    if data is None:
        return
    items = data["items"]
    if not isinstance(items, list) or any(not isinstance(item, dict) for item in items):
        report[-1]["status"] = "invalid_shape"
        return
    report[-1]["item_count"] = len(items)
    if not items:
        report[-1]["status"] = "no_sample"
        return

    identifier = items[0].get("id")
    if service == "COURTSLOT":
        valid_id = isinstance(identifier, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", identifier)
        detail_path = f"{path}/{{facility_id}}"
    else:
        valid_id = type(identifier) is int and identifier > 0
        detail_path = f"{path}/{{event_id}}"
    if not valid_id or not set(sample_fields).issubset(items[0]):
        report[-1]["status"] = "invalid_shape"
        return
    report[-1]["sample_fields"] = list(sample_fields)

    detail = await check(client, report, service, f"{path}/{identifier}", sample_fields)
    report[-1]["endpoint"] = detail_path
    if detail is not None and detail["id"] != identifier:
        report[-1]["status"] = "invalid_shape"
    if service == "COURTSLOT":
        data = await check(client, report, service, f"{path}/{identifier}/availability",
                           ("facility_id", "slots", "updated_at"), window)
        report[-1]["endpoint"] = f"{detail_path}/availability"
        if data is not None and (data["facility_id"] != identifier or not isinstance(data["slots"], list)):
            report[-1]["status"] = "invalid_shape"


async def smoke(http):
    start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    window = {"start": start.isoformat(), "end": (start + timedelta(hours=1)).isoformat()}
    courtslot, localloop, aeriva = [], [], []
    await asyncio.gather(
        catalog(Partners(http), courtslot, "COURTSLOT", "/api/public/facilities",
                ("id", "name", "type", "location", "status"), window),
        catalog(Partners(http), localloop, "LOCALLOOP", "/api/public/events",
                ("id", "title", "capacity", "waitlist_enabled", "status"), window),
        check(Partners(http), aeriva, "AERIVA", "/api/v1/environment/assessment",
              ("location", "data_status", "periods"), dict(window, lat=-6.9175, lon=107.6191)),
    )
    ready = all(entry["status"] == "available" for entry in courtslot + localloop)
    ready = ready and aeriva[0]["status"] in ("available", "not_configured")
    return {"ready": ready, "checks": courtslot + localloop + aeriva}


async def main():
    async with httpx.AsyncClient(follow_redirects=False, trust_env=False) as http:
        report = await smoke(http)
    print(json.dumps(report, indent=2))
    return 0 if report["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
