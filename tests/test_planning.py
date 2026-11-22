import asyncio
import json
import os
from datetime import UTC, datetime, timedelta
from tempfile import TemporaryDirectory
from unittest import TestCase, mock

import httpx
from fastapi.testclient import TestClient

from app.bmkg import BMKG, FEED
from app.environment import ForecastPeriod, GeoPoint
from app.forecast import OpenMeteo
from app.main import create_app

MIDNIGHT = datetime(2026, 11, 23, tzinfo=UTC)
START = MIDNIGHT - timedelta(hours=1)
KEY = "a" * 32
HEADERS = {"X-API-Key": KEY}
DETAIL = f"{FEED}/CJB20261122003_alert.xml"
FEED_XML = f"<rss><channel><item><link>{DETAIL}</link></item></channel></rss>"
CAP_XML = f"""
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
<identifier>test-alert</identifier><sent>{START.isoformat()}</sent>
<status>Actual</status><scope>Public</scope><msgType>Alert</msgType>
<info><language>id</language><event>Hujan Lebat dan Petir</event><effective>{START.isoformat()}</effective>
<expires>{MIDNIGHT.isoformat()}</expires><headline>Uji CAP</headline>
<area><polygon>-7,107 -7,108 -6,108 -6,107 -7,107</polygon></area></info>
</alert>
"""


class PlanningAPI(TestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.enterContext(mock.patch.dict(os.environ, dict(DATABASE_PATH=f"{directory}/test.db",
                                                          JWT_SECRET="z" * 32,
                                                          PARTNER_KEYS=json.dumps({"localloop": KEY}))))
        self.calls = []
        self.bmkg_available = True
        self.weather_available = True
        self.api = self.enterContext(TestClient(create_app(self, lambda: START, self)))

    async def slots(self, point, period, *, planning=False):
        async with httpx.AsyncClient(transport=httpx.MockTransport(self.upstream)) as http:
            return await OpenMeteo(http).slots(point, period, planning=planning)

    async def warnings(self, point, period, now):
        async with httpx.AsyncClient(transport=httpx.MockTransport(self.upstream)) as http:
            return await BMKG(http).warnings(point, period, now)

    def upstream(self, request):
        url = str(request.url)
        self.calls.append(url)
        if url == FEED or url == DETAIL:
            return (httpx.Response(200, text=FEED_XML if url == FEED else CAP_XML)
                    if self.bmkg_available else httpx.Response(503))
        hours = [int(t.timestamp()) for t in (START, MIDNIGHT, MIDNIGHT + timedelta(hours=1))]
        if "air-quality" in url:
            return httpx.Response(200, json={"hourly": {"time": hours, "us_aqi": [90, 30, 30], "pm2_5": [14, 12, 10]}})
        if not self.weather_available:
            return httpx.Response(503)
        return httpx.Response(200, json={"hourly": {"time": hours, "temperature_2m": [25] * 3,
                                              "apparent_temperature": [27, 25, 25],
                                              "precipitation_probability": [0, 80, 10], "uv_index": [1] * 3,
                                              "rain": [0, 4, 0], "showers": [0, 2, 0],
                                              "relative_humidity_2m": [80] * 3, "weather_code": [3, 3, 3]}})

    def planning(self, start=START, end=MIDNIGHT, lat=-6.9, headers=HEADERS):
        return self.api.get("/api/v1/environment/planning-data", params={
            "lat": lat, "lon": 107.6, "start": start.isoformat(), "end": end.isoformat(),
        }, headers=headers)

    def test_planning_rain_alignment_and_cap_separation(self):
        data = self.planning(start=START + timedelta(minutes=30)).json()
        self.assertEqual(data["rain_mode"], "B")
        self.assertEqual(data["warnings"][0]["source"], "BMKG")
        slot = data["periods"][0]
        self.assertEqual(slot["start"], "2026-11-22T23:00:00Z")
        self.assertEqual(slot["levels"], {"rain": 2, "uv": 0, "heat": 1, "air": 1})
        values = {i["type"]: i["value"] for i in slot["indicators"]}
        self.assertEqual((values["rain_amount"], values["precipitation_probability"]), (6, 80))
        self.assertEqual((values["pm2_5"], values["relative_humidity"], values["weather_code"]), (14, 80, 3))
        self.assertTrue(any("end_date=2026-11-23" in url for url in self.calls))

    def test_cap_failure_preserves_hourly_outlook_and_misses_do_not_escalate(self):
        self.assertEqual(self.planning(lat=-8).json()["warnings"], [])
        self.assertEqual(self.planning(MIDNIGHT, MIDNIGHT + timedelta(hours=1)).json()["warnings"], [])
        self.bmkg_available = False
        data = self.planning().json()
        self.assertEqual((data["warning_status"], data["rain_mode"]), ("unavailable", "B"))
        self.weather_available = False
        data = self.planning().json()
        self.assertIsNone(data["rain_mode"])
        self.assertIsNone(data["periods"][0]["levels"]["rain"])

    def test_legacy_shape_and_auth_unchanged(self):
        self.assertEqual(self.planning(headers={}).status_code, 401)
        result = self.api.get("/api/v1/environment/assessment", params={
            "lat": -6.9, "lon": 107.6, "start": START.isoformat(), "end": MIDNIGHT.isoformat(),
        }, headers={"X-API-Key": KEY}).json()
        self.assertNotIn("levels", result["periods"][0])
        self.assertEqual({i["type"] for i in result["periods"][0]["indicators"]},
                         {"us_aqi", "temperature", "apparent_temperature", "precipitation_probability", "uv_index"})


class CAPCache(TestCase):
    def test_shared_fetch_and_rejects_non_bmkg_link(self):
        calls = []
        feed = FEED_XML.replace("</channel>", '<item><link>https://other.example/cap.xml</link></item></channel>')

        def handle(request):
            calls.append(str(request.url))
            return httpx.Response(200, text=feed if str(request.url) == FEED else CAP_XML)

        async def check():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
                service = BMKG(http)
                statuses = await asyncio.gather(*(service.warnings(GeoPoint(-6.9, 107.6),
                    ForecastPeriod(START, MIDNIGHT), START) for _ in range(3)))
                self.assertEqual([status for status, _ in statuses], ["unavailable"] * 3)

        asyncio.run(check())
        self.assertEqual(calls, [FEED, DETAIL])
