import asyncio
import json
import os
from datetime import UTC, datetime, timedelta
from tempfile import TemporaryDirectory
from unittest import TestCase, mock

import httpx
from fastapi.testclient import TestClient

from app.environment import ForecastPeriod, GeoPoint
from app.forecast import OpenMeteo
from app.main import create_app

NOW = datetime(2026, 11, 22, 1, tzinfo=UTC)
KEY = "a" * 32
HEADERS = {"X-API-Key": KEY}
QUERY = dict(lat=-6.9, lon=107.6, start=NOW.isoformat(), end=(NOW + timedelta(hours=2)).isoformat())
BASE = "/api/v1/environment"


def upstream(request, air=True):
    hours = [int(NOW.timestamp()), int(NOW.timestamp()) + 3600]
    if "air-quality" in request.url.host:
        return (httpx.Response(200, json={"hourly": {"time": hours, "us_aqi": [100, 30]}})
                if air else httpx.Response(503))
    return httpx.Response(200, json={"hourly": {"time": hours, "temperature_2m": [25, 25],
                                              "apparent_temperature": [27, 25],
                                              "precipitation_probability": [0, 0], "uv_index": [1, 1]}})


class API(TestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.enterContext(mock.patch.dict(os.environ, dict(DATABASE_PATH=f"{directory}/test.db",
                                                          JWT_SECRET="z" * 32,
                                                          PARTNER_KEYS=json.dumps({"localloop": KEY, "courtslot": "b" * 32}))))
        self.air = True

        class Provider:
            async def slots(_, point, period):
                async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: upstream(req, self.air))) as http:
                    return await OpenMeteo(http).slots(point, period)

        self.api = self.enterContext(TestClient(create_app(Provider(), lambda: NOW)))

    def test_partner_assessment_recommends_earliest_best_period(self):
        result = self.api.get(f"{BASE}/assessment", params=QUERY, headers=HEADERS).json()
        self.assertEqual(result["data_status"], "available")
        self.assertEqual([p["caution_level"] for p in result["periods"]], ["moderate", "good"])
        result = self.api.get(f"{BASE}/recommendations", params=QUERY, headers=HEADERS).json()
        self.assertEqual(result["recommended_period"]["start"], "2026-11-22T02:00:00Z")

    def test_partial_forecast_is_not_good(self):
        self.air = False
        result = self.api.get(f"{BASE}/assessment", params=QUERY, headers=HEADERS).json()
        self.assertEqual(result["data_status"], "partial")
        self.assertIsNone(result["periods"][0]["caution_level"])
        self.assertIsNone(self.api.get(f"{BASE}/recommendations", params=QUERY, headers=HEADERS)
                          .json()["recommended_period"])

    def test_window_and_auth_errors(self):
        self.assertEqual(self.api.get(f"{BASE}/assessment", params=QUERY).json()["error"]["code"], "INVALID_API_KEY")
        for args, expected in (
            (dict(QUERY, lat=91), 400), (dict(QUERY, start="2026-11-22T01:00:00"), 400),
            (dict(QUERY, start=str(int(NOW.timestamp()))), 400),
            (dict(QUERY, end="2026-11-28T01:00:00Z", start="2026-11-27T01:00:00Z"), 422),
        ):
            self.assertEqual(self.api.get(f"{BASE}/assessment", params=args, headers=HEADERS).status_code, expected)

    def test_partner_budgets_are_independent(self):
        path = f"{BASE}/assessment"
        for _ in range(60):
            self.assertEqual(self.api.get(path, headers=HEADERS).status_code, 400)
        limited = self.api.get(path, headers=HEADERS)
        self.assertEqual(limited.status_code, 429)
        self.assertIn("Retry-After", limited.headers)
        self.assertEqual(self.api.get(path, headers={"X-API-Key": "b" * 32}).status_code, 400)

    def test_user_registration_and_login(self):
        user = dict(email="demo@example.org", name="Akun Uji", password="test-password-only")
        self.assertEqual(self.api.post("/api/v1/auth/register", json=user).status_code, 201)
        self.assertEqual(self.api.post("/api/v1/auth/register", json=user).status_code, 409)
        token = self.api.post("/api/v1/auth/login", json=user).json()["access_token"]
        self.assertEqual(self.api.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
                         .json()["email"], user["email"])

    def test_user_data_is_private_and_conflicts_do_not_overwrite(self):
        def register(email):
            data = dict(email=email, name="Akun Uji", password="test-password-only")
            self.assertEqual(self.api.post("/api/v1/auth/register", json=data).status_code, 201)
            token = self.api.post("/api/v1/auth/login", json=data).json()["access_token"]
            return {"Authorization": f"Bearer {token}"}

        a, b = register("one@example.org"), register("two@example.org")
        path = "/api/v1/user-data"
        self.assertEqual(self.api.get(path).status_code, 401)
        self.assertEqual(self.api.get(path, headers=a).json(), {"revision": 0, "data": None})
        original = {"sessions": [{"id": "1"}], "plans": [], "preferences": {"city": "Bandung"}}
        self.assertEqual(self.api.put(path, headers=a, json={"revision": 0, "data": original}).json(), {"revision": 1})
        self.assertEqual(self.api.get(path, headers=b).json(), {"revision": 0, "data": None})
        conflict = self.api.put(path, headers=a, json={"revision": 0, "data": {"sessions": []}})
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(self.api.get(path, headers=a).json(), {"revision": 1, "data": original})

    def test_openapi_documents_runtime_validation_errors(self):
        spec = self.api.get("/openapi.json").json()
        for operation in ("register", "login"):
            path = f"/api/v1/auth/{operation}"
            responses = spec["paths"][path]["post"]["responses"]
            self.assertNotIn("422", responses)
            invalid = self.api.post(path, json={})
            self.assertEqual(invalid.status_code, 400)
            example = responses["400"]["content"]["application/json"]
            self.assertEqual(example["schema"]["$ref"], "#/components/schemas/ErrorResponse")
            self.assertEqual(example["example"]["error"]["code"], invalid.json()["error"]["code"])
        assessment = spec["paths"][f"{BASE}/assessment"]["get"]
        self.assertEqual(assessment["security"], [{"APIKeyHeader": []}, {"HTTPBearer": []}])
        self.assertIn("Retry-After", assessment["responses"]["429"]["headers"])

    def test_forecast_cache_reuses_provider_snapshot(self):
        async def run():
            requests = []

            def handler(request):
                requests.append(request)
                return upstream(request)

            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
                provider = OpenMeteo(http)
                period = ForecastPeriod(NOW + timedelta(minutes=15), NOW + timedelta(hours=2))
                first = await provider.slots(GeoPoint(-6.9, 107.6), period)
                second = await provider.slots(GeoPoint(-6.9, 107.6), period)
            self.assertEqual(first, second)
            self.assertEqual(len(requests), 2)
            self.assertEqual(first[0].start, period.start)

        asyncio.run(run())
