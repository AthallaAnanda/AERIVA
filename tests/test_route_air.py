from datetime import UTC, datetime

import httpx
from fastapi.testclient import TestClient

from activity_service.main import create_app

NIGHT = 1796860800000
FIRST = {"at": NIGHT, "row": 209, "col": 717}
SECOND = {"at": NIGHT + 10800000, "row": 208, "col": 718}
AUTH = {"Authorization": "Bearer fixture-member"}


def test_route_air_batches_coarse_cells_reuses_cache_and_sends_no_core_token_upstream(tmp_path, monkeypatch):
    monkeypatch.setenv("AERIVA_BASE_URL", "https://core.example.org")
    requests = []

    def upstream(request):
        if request.url.host == "core.example.org":
            assert request.url.path == "/api/v1/auth/me"
            return httpx.Response(200, json={"recording_id": "c" * 64}) if request.headers.get("authorization") == AUTH["Authorization"] else httpx.Response(401)
        assert request.url.host == "air-quality-api.open-meteo.com"
        assert "authorization" not in request.headers and "x-api-key" not in request.headers
        requests.append(dict(request.url.params))
        seconds = NIGHT // 1000
        units = {"time": "unixtime", "us_aqi": "USAQI", "pm2_5": "μg/m³"}
        return httpx.Response(200, json=[
            {"latitude": -6.8, "longitude": 107.2, "hourly_units": {**units, "us_aqi": "EAQI"},
             "hourly": {"time": [seconds, seconds + 3600, seconds + 10800], "us_aqi": [82, 16, 99], "pm2_5": [25.1, 3, 27.3]}},
            {"latitude": -6.4, "longitude": 106.8, "location_id": 1, "hourly_units": units,
             "hourly": {"time": [seconds, seconds + 10800], "us_aqi": [72], "pm2_5": [20.3, 21.6]}},
        ])

    app = create_app(tmp_path / "route.db", httpx.MockTransport(upstream), cams_enabled=True,
                     clock=lambda: datetime(2026, 12, 10, 4, tzinfo=UTC))
    with TestClient(app) as client:
        endpoint = "/api/v1/route-air"
        assert client.post(endpoint, json={"cells": [FIRST]}, headers={"Authorization": "Bearer expired"}).status_code == 401
        assert client.post(endpoint, json={"cells": [{**FIRST, "lat": -6.123}]}, headers=AUTH).status_code == 422
        response = client.post(endpoint, json={"cells": [FIRST, SECOND, FIRST]}, headers=AUTH)
        assert response.status_code == 200, response.text
        assert response.json()["source"] == "cams_global"
        assert response.json()["resolution_hours"] == 3
        rows = response.json()["readings"]
        assert rows == [{**SECOND, "aq": None, "pm25": 27.3}, {**FIRST, "aq": 72, "pm25": 20.3}]
        assert requests == [{"latitude": "-6.8,-6.4", "longitude": "107.2,106.8", "start_date": "2026-12-10",
                             "end_date": "2026-12-10", "timezone": "GMT", "timeformat": "unixtime",
                             "hourly": "us_aqi,pm2_5", "domains": "cams_global", "cell_selection": "nearest"}]
        assert client.post(endpoint, json={"cells": [SECOND, FIRST]}, headers=AUTH).json()["readings"] == rows
        assert len(requests) == 1
        out = client.post(endpoint, json={"cells": [{**FIRST, "at": NIGHT + 21600000}, {**FIRST, "at": 0}]}, headers=AUTH)
        assert out.json()["readings"] == []
        assert client.post(endpoint, json={"cells": [FIRST]}, headers=AUTH).status_code == 200
        assert client.post(endpoint, json={"cells": [FIRST]}, headers=AUTH).status_code == 429


def test_route_air_source_unavailable_does_not_create_model_numbers(tmp_path, monkeypatch):
    monkeypatch.setenv("AERIVA_BASE_URL", "https://core.example.org")
    def upstream(request):
        return httpx.Response(200, json={"id": 42}) if request.url.host == "core.example.org" else httpx.Response(503)
    for enabled in (False, True):
        app = create_app(tmp_path / "route.db", httpx.MockTransport(upstream), cams_enabled=enabled,
                         clock=lambda: datetime(2026, 12, 10, 4, tzinfo=UTC))
        with TestClient(app) as client:
            result = client.post("/api/v1/route-air", json={"cells": [FIRST]}, headers=AUTH)
            assert client.get("/api/v1/activities/consent", headers=AUTH).status_code == 503
        assert result.status_code == (200 if enabled else 503)
        if enabled:
            assert result.json()["readings"] == []
