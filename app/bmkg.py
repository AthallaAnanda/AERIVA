"""ACL for the official BMKG public CAP feed. Matches polygons, never guesses from place names."""
import asyncio
import re
from datetime import UTC, datetime
from math import isfinite
from time import monotonic
from xml.etree import ElementTree as ET

import httpx

from .planning import OfficialWarning

FEED = "https://www.bmkg.go.id/alerts/nowcast/id"
DETAIL = re.compile(re.escape(FEED) + r"/[A-Za-z0-9_-]{1,64}_alert\.xml")
CAP = "{urn:oasis:names:tc:emergency:cap:1.2}"
MAX_BYTES = 512 * 1024
MAX_ALERTS = 40


def parse_time(raw):
    value = datetime.fromisoformat(raw)
    if value.utcoffset() is None:
        raise ValueError("CAP time must have an offset")
    return value.astimezone(UTC)


def contains(point, polygon):
    inside = False
    for (y1, x1), (y2, x2) in zip(polygon, polygon[1:]):
        if min(x1, x2) <= point.lon <= max(x1, x2) and min(y1, y2) <= point.lat <= max(y1, y2):
            cross = (point.lon - x1) * (y2 - y1) - (point.lat - y1) * (x2 - x1)
            if abs(cross) < 1e-12:
                return True
        if (y1 > point.lat) != (y2 > point.lat):
            if point.lon < (x2 - x1) * (point.lat - y1) / (y2 - y1) + x1:
                inside = not inside
    return inside


def alert_details(root, url):
    if root.tag != f"{CAP}alert":
        raise ValueError("Invalid CAP document")
    if (root.findtext(f"{CAP}status"), root.findtext(f"{CAP}scope")) != ("Actual", "Public"):
        return None
    kind = root.findtext(f"{CAP}msgType")
    references = {item.split(",")[1] for item in (root.findtext(f"{CAP}references") or "").split()
                  if len(item.split(",")) == 3}
    if kind == "Cancel":
        return (references, [])
    if kind not in ("Alert", "Update"):
        return None
    identifier = root.findtext(f"{CAP}identifier")
    issued = parse_time(root.findtext(f"{CAP}sent"))
    result = []
    for info in root.findall(f"{CAP}info"):
        def field(name):
            return info.findtext(f"{CAP}{name}") or ""

        event = field("event")
        if field("language").lower() not in ("", "id", "id-id") or "hujan" not in event.casefold():
            continue
        start, end = parse_time(field("effective")), parse_time(field("expires"))
        polygons = []
        for poly in info.findall(f"{CAP}area/{CAP}polygon"):
            ring = tuple(tuple(map(float, pair.split(","))) for pair in (poly.text or "").split())
            if len(ring) < 4 or ring[0] != ring[-1] or any(
                len(pair) != 2 or not all(isfinite(v) for v in pair) or
                not -90 <= pair[0] <= 90 or not -180 <= pair[1] <= 180 for pair in ring
            ):
                raise ValueError("Invalid CAP polygon")
            polygons.append(ring)
        if not identifier or not polygons or end <= start:
            raise ValueError("Could not establish CAP coverage")
        warning = OfficialWarning(identifier, event, field("headline") or event, field("description"),
                                  issued, start, end, url)
        result.append((warning, polygons))
    return (references if kind == "Update" else set(), result)


class BMKG:
    def __init__(self, http):
        self.http = http
        self.snapshot = (False, [])
        self.expires_at = 0
        self.lock = asyncio.Lock()

    async def xml(self, url):
        async with self.http.stream("GET", url) as response:
            response.raise_for_status()
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=16384):
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise ValueError("BMKG document too large")
        text = body.decode("utf-8")
        if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
            raise ValueError("Unexpected XML declarations")
        return ET.fromstring(text)

    async def refresh(self):
        async with self.lock:
            if monotonic() < self.expires_at:
                return self.snapshot
            documents = []
            complete = False
            try:
                async with asyncio.timeout(8.5):
                    feed = await self.xml(FEED)
                    items = feed.find("channel") if feed.tag == "rss" else None
                    if items is None:
                        raise ValueError("Invalid RSS document")
                    links = list(dict.fromkeys(item.findtext("link") or "" for item in items.findall("item")))
                    allowed = [url for url in links if DETAIL.fullmatch(url)]
                    complete = len(allowed) == len(links) <= MAX_ALERTS
                    semaphore = asyncio.Semaphore(8)

                    async def detail(url):
                        async with semaphore:
                            try:
                                documents.append(alert_details(await self.xml(url), url) or (set(), []))
                            except (httpx.HTTPError, ET.ParseError, ValueError, TypeError):
                                documents.append(None)

                    await asyncio.gather(*(detail(url) for url in allowed[:MAX_ALERTS]))
            except (httpx.HTTPError, ET.ParseError, ValueError, TimeoutError):
                complete = False
            superseded = set().union(*(doc[0] for doc in documents if doc))
            warnings = [entry for doc in documents if doc for entry in doc[1] if entry[0].id not in superseded]
            self.snapshot = (complete and all(doc is not None for doc in documents), warnings)
            # Cache failures as well, and never serve expired alerts to fill a network outage.
            self.expires_at = monotonic() + 120
            return self.snapshot

    async def warnings(self, point, period, now):
        complete, items = await self.refresh()
        matches = {item.id: item for item, polygons in items
                   if item.issued_at <= now and item.expires > max(period.start, now) and item.effective < period.end
                   and any(contains(point, polygon) for polygon in polygons)}
        return ("available" if complete else "unavailable"), sorted(matches.values(), key=lambda a: a.effective)
