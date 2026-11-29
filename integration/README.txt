AERIVA Integration — development setup

This read-only service is intended to run outside the STB. It is a development
integration adapter, not a deployed service and not evidence of a live connection.
Use the Python dependencies in the repository requirements.txt. From the project
root, set LOCALLOOP_BASE_URL, LOCALLOOP_API_KEY, COURTSLOT_BASE_URL and
COURTSLOT_API_KEY in the server environment, then run:

  uvicorn integration.service:app --host 127.0.0.1 --port 8090

GET /api/events[/{event_id}] reads published LocalLoop events. GET /api/places,
/api/places/{facility_id}, and /api/places/{facility_id}/availability read
CourtSlot facilities and aggregate availability. API docs are at /docs.
Until provider configuration exists, the service returns 503 rather than fake data.
Location coordinates are never inferred from event address text, and availability
is not a confirmed reservation. CourtSlot facilities are not medical facilities.

Both catalogs say partner access requires separately issued X-API-Key credentials;
the proposed public hostnames must be confirmed. Partner keys stay on the server,
never in the mobile application or source control. Do not expose this development
adapter to the public without access controls, rate limits, HTTPS, and further tests.
