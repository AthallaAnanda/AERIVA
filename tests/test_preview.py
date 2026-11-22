import asyncio
from types import SimpleNamespace
from unittest import TestCase

from integration.preview import preview


class Partners:
    def __init__(self, location):
        self.location = location
        self.calls = []

    async def get(self, service, path, params=None):
        self.calls.append((service, path, params))
        if service == "LOCALLOOP":
            return {"status": "available", "data": {
                "event_format": "in_person", "starts_at": "2026-11-22T01:00:00Z",
                "ends_at": "2026-11-22T03:00:00Z", "location": "Bandung", **self.location,
            }}
        if service == "COURTSLOT":
            return {"status": "available", "data": {"location": {"lat": -6.9, "lon": 107.6}, "slots": []}}
        return {"status": "unavailable"}


class Preview(TestCase):
    def test_missing_coordinates_are_not_guessed(self):
        client = Partners({})
        args = SimpleNamespace(event_id=7, facility_id="fac-demo-01", start=None, end=None, lat=None, lon=None)
        result = asyncio.run(preview(client, args))
        self.assertEqual(result["environment"]["status"], "location_required")
        self.assertEqual(result["availability"]["status"], "available")
        self.assertEqual(client.calls[0][1], "/api/public/events/7")

    def test_environment_failure_preserves_other_sources(self):
        client = Partners({"latitude": -6.9, "longitude": 107.6})
        args = SimpleNamespace(event_id=7, facility_id="fac-demo-01", start=None, end=None, lat=None, lon=None)
        result = asyncio.run(preview(client, args))
        self.assertEqual(result["environment"]["status"], "unavailable")
        self.assertEqual(result["availability"]["status"], "available")
        self.assertFalse(result["is_reservation_confirmation"])
