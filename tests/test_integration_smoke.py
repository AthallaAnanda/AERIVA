import asyncio
import json
import os
from unittest import TestCase
from unittest.mock import patch

import httpx

from integration.smoke import smoke


class IntegrationSmoke(TestCase):
    def report(self, handler, **config):
        async def run():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
                return await smoke(http)

        with patch.dict(os.environ, config, clear=True):
            return asyncio.run(run())

    def test_authenticated_catalogs_and_availability(self):
        facility = {"id": "fac-demo-01", "name": "Demo", "type": "sports", "location": None, "status": "open"}
        event = {"id": 7, "title": "Demo", "status": "published", "capacity": 40, "waitlist_enabled": True}

        def handler(request):
            path = request.url.path
            if request.url.host == "court.example":
                self.assertEqual(request.headers["X-API-Key"], "court-test-key")
                if path.endswith("/availability"):
                    self.assertTrue(request.url.params["start"].endswith("+00:00"))
                    return httpx.Response(200, json={"facility_id": facility["id"], "slots": [], "updated_at": None})
                if path == "/api/public/facilities":
                    return httpx.Response(200, json={"items": [facility], "next_cursor": None})
                self.assertEqual(path, f"/api/public/facilities/{facility['id']}")
                return httpx.Response(200, json=facility)
            self.assertEqual(request.url.host, "loop.example")
            self.assertEqual(request.headers["X-API-Key"], "loop-test-key")
            if path == "/api/public/events":
                return httpx.Response(200, json={"items": [event]})
            self.assertEqual(path, "/api/public/events/7")
            return httpx.Response(200, json=event)

        report = self.report(handler, COURTSLOT_BASE_URL="https://court.example", COURTSLOT_API_KEY="court-test-key",
                             LOCALLOOP_BASE_URL="https://loop.example", LOCALLOOP_API_KEY="loop-test-key")
        self.assertTrue(report["ready"])
        self.assertEqual([entry["status"] for entry in report["checks"]], ["available"] * 5 + ["not_configured"])
        self.assertNotIn("test-key", json.dumps(report))
        self.assertNotIn("fac-demo-01", json.dumps(report))

    def test_auth_failure_and_empty_catalog_do_not_pass(self):
        def handler(request):
            if request.url.host == "court.example":
                return httpx.Response(401, json={"message": "do not log this"})
            return httpx.Response(200, json={"items": []})

        report = self.report(handler, COURTSLOT_BASE_URL="https://court.example", COURTSLOT_API_KEY="court-test-key",
                             LOCALLOOP_BASE_URL="https://loop.example", LOCALLOOP_API_KEY="loop-test-key")
        self.assertFalse(report["ready"])
        self.assertEqual(report["checks"][0]["http_status"], 401)
        self.assertEqual(report["checks"][1]["status"], "no_sample")
        self.assertNotIn("do not log this", json.dumps(report))
