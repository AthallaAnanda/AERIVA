import os
from unittest import TestCase
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from integration_service.main import create_app

START = "2026-12-09T09:00:00+07:00"
END = "2026-12-09T10:00:00+07:00"
EVENT = {"id": 7, "title": "Demo", "status": "published", "event_format": "in_person",
         "starts_at": START, "ends_at": END, "location": "Bandung", "participants": ["private"]}
FACILITY = {"id": "fac-demo-01", "name": "Demo Park", "type": "park", "address": "Bandung",
            "status": "open", "location": {"lat": -6.9, "lon": 107.6}, "updated_at": START}


class IntegrationAPI(TestCase):
    def setUp(self):
        self.calls = []
        self.event = dict(EVENT)
        self.auth_status = 200
        self.availability_status = 200
        self.config = {
            "AERIVA_BASE_URL": "https://core.example",
            "COURTSLOT_BASE_URL": "https://court.example",
            "COURTSLOT_API_KEY": "court-test-key",
            "LOCALLOOP_BASE_URL": "https://loop.example",
            "LOCALLOOP_API_KEY": "loop-test-key",
            "INTEGRATION_CORS_ORIGINS": "http://localhost:8081",
        }
        self.enterContext(patch.dict(os.environ, self.config, clear=True))
        self.client = self.enterContext(TestClient(create_app(httpx.MockTransport(self.upstream))))
        self.headers = {"Authorization": "Bearer user-token"}

    def upstream(self, request):
        self.calls.append(request.url)
        host, path = request.url.host, request.url.path
        if host == "core.example":
            self.assertEqual(request.headers["Authorization"], "Bearer user-token")
            self.assertNotIn("X-API-Key", request.headers)
            if path == "/api/v1/auth/me":
                return httpx.Response(self.auth_status, json={"id": 1})
            self.assertEqual(path, "/api/v1/environment/assessment")
            return httpx.Response(200, json={"location": dict(request.url.params), "data_status": "partial", "periods": []})
        self.assertNotIn("Authorization", request.headers)
        if host == "loop.example":
            self.assertEqual(request.headers["X-API-Key"], "loop-test-key")
            if path == "/api/public/events":
                return httpx.Response(200, json={"items": [self.event]})
            self.assertEqual(path, "/api/public/events/7")
            return httpx.Response(200, json=self.event)
        self.assertEqual(host, "court.example")
        self.assertEqual(request.headers["X-API-Key"], "court-test-key")
        if path == "/api/public/facilities":
            return httpx.Response(200, json={"items": [FACILITY], "next_cursor": None})
        if path.endswith("/availability"):
            if self.availability_status == 429:
                return httpx.Response(429, json={"message": "private upstream error"}, headers={"Retry-After": "15"})
            return httpx.Response(200, json={"facility_id": FACILITY["id"], "updated_at": START, "slots": [
                {"unit_id": "demo", "start": START, "end": END, "status": "available", "remaining_capacity": 2}
            ]})
        self.assertEqual(path, f"/api/public/facilities/{FACILITY['id']}")
        return httpx.Response(200, json=FACILITY)

    def get(self, path, **params):
        return self.client.get(path, headers=self.headers, params=params)

    def test_only_health_is_open_and_invalid_login_never_calls_partners(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok"})
        self.assertEqual(self.client.get("/api/events").status_code, 401)
        self.assertFalse(self.calls)
        self.auth_status = 401
        self.assertEqual(self.get("/api/events").status_code, 401)
        self.assertEqual([url.host for url in self.calls], ["core.example"])
        self.auth_status = 503
        self.assertEqual(self.get("/api/events").status_code, 503)
        self.assertTrue(all(url.host == "core.example" for url in self.calls))

    def test_catalog_filters_and_no_participant_fields(self):
        events = self.get("/api/events", q="demo", event_format="in_person")
        self.assertEqual(events.headers["Cache-Control"], "no-store")
        self.assertEqual(events.json()["data"]["items"][0]["id"], 7)
        self.assertNotIn("participants", events.text)
        self.assertEqual(dict(self.calls[-1].params), {"q": "demo", "event_format": "in_person"})
        facilities = self.get("/api/facilities", lat=-6.9, lon=107.6, radius_km=5)
        self.assertEqual(facilities.json()["data"]["items"][0]["id"], FACILITY["id"])
        detail = self.get(f"/api/facilities/{FACILITY['id']}")
        self.assertEqual(detail.json()["status"], "available")

    def test_outlook_never_guesses_location_and_skips_online_events(self):
        self.assertEqual(self.get("/api/event-outlook", event_id=7).json()["environment"]["status"], "location_required")
        self.assertFalse(any(url.path.endswith("/assessment") for url in self.calls))
        result = self.get("/api/event-outlook", event_id=7, lat=-6.91, lon=107.61).json()
        self.assertEqual(result["environment"]["status"], "available")
        self.assertEqual(float(self.calls[-1].params["lat"]), -6.91)
        self.event["event_format"] = "online"
        result = self.get("/api/event-outlook", event_id=7).json()
        self.assertEqual(result["environment"]["status"], "not_applicable")
        self.assertEqual(self.calls[-1].host, "loop.example")

    def test_combined_preview_preserves_results_when_availability_is_limited(self):
        self.availability_status = 429
        response = self.get("/api/visit-preview", event_id=7, facility_id=FACILITY["id"])
        result = response.json()
        self.assertEqual(result["event"]["status"], "available")
        self.assertEqual(result["facility"]["status"], "available")
        self.assertEqual(result["environment"]["status"], "available")
        self.assertEqual(result["availability"], {"status": "unavailable", "http_status": 429, "retry_after": "15"})
        self.assertFalse(result["is_reservation_confirmation"])
        self.assertNotIn("private upstream error", response.text)
        assessment = next(url for url in self.calls if url.path.endswith("/assessment"))
        self.assertEqual(float(assessment.params["lat"]), FACILITY["location"]["lat"])

    def test_combined_preview_uses_explicit_slot_and_facility_coordinates(self):
        self.event.update({"starts_at": "2026-12-09T07:00:00+07:00", "ends_at": "2026-12-09T08:00:00+07:00",
                           "latitude": -6.2, "longitude": 106.8})
        result = self.get("/api/visit-preview", event_id=7, facility_id=FACILITY["id"], start=START, end=END).json()
        self.assertEqual(result["availability"]["data"]["slots"][0]["unit_id"], "demo")
        for suffix in ("/availability", "/assessment"):
            request = next(url for url in self.calls if url.path.endswith(suffix))
            self.assertEqual({k: request.params[k] for k in ("start", "end")}, {"start": START, "end": END})
        self.assertEqual(float(request.params["lon"]), FACILITY["location"]["lon"])
        self.assertFalse(result["is_reservation_confirmation"])

    def test_slot_range_and_coordinates_are_validated_before_partner_calls(self):
        path = f"/api/facilities/{FACILITY['id']}/availability"
        for route, params in (
            (path, {"start": START, "end": START}),
            (path, {"start": START, "end": "2026-12-30T10:00:00+07:00"}),
            (path, {"start": START[:19], "end": END}),
            ("/api/event-outlook", {"event_id": 7, "lat": -6.9}),
            ("/api/event-outlook", {"event_id": 7, "lat": 91, "lon": 107.6}),
            ("/api/facilities", {"radius_km": 2}),
            ("/api/visit-preview", {"facility_id": FACILITY["id"], "event_id": 0}),
        ):
            with self.subTest(route=route, params=params):
                self.assertEqual(self.get(route, **params).status_code, 422)
        self.assertTrue(all(url.host == "core.example" for url in self.calls))
        available = self.get(path, start=START, end=END).json()
        self.assertEqual(available["data"]["slots"][0]["status"], "available")
        self.assertFalse(available["is_reservation_confirmation"])

    def test_missing_or_invalid_partner_data_is_not_reported_as_available(self):
        with patch.dict(os.environ, {"COURTSLOT_API_KEY": ""}):
            self.assertEqual(self.get("/api/facilities").json(), {"status": "not_configured"})
        self.event["status"] = "draft"
        self.assertEqual(self.get("/api/events/7").json(), {"status": "unavailable", "http_status": 502})
