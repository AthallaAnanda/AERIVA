import hashlib
import json
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from activity_service.main import MAX_CHUNK_BYTES, create_app

BASE = "/api/v1/activities"
EPOCH = 1796860800000
META = {"title": "Morning ride", "sport": "Cycling", "source": "gps", "startedAt": EPOCH,
        "endedAt": EPOCH + 90000, "elapsedMs": 90000, "activeMs": 80000, "movingMs": 50000, "metres": 100, "gaps": 1}


@pytest.fixture
def service(tmp_path, monkeypatch):
    monkeypatch.setenv("AERIVA_BASE_URL", "https://core.example.org")

    def core(req):
        assert str(req.url) == "https://core.example.org/api/v1/auth/me"
        assert "x-api-key" not in req.headers
        authorization = req.headers.get("authorization")
        if authorization == "Bearer old-core":
            return httpx.Response(200, json={"id": 1, "email": "test@example.org"})
        owner = {"Bearer owner-one": "a" * 64, "Bearer owner-two": "b" * 64}.get(authorization)
        return httpx.Response(200, json={"id": 1, "recording_id": owner}) if owner else httpx.Response(401)

    with TestClient(create_app(tmp_path / "private.db", httpx.MockTransport(core))) as client:
        yield client


def auth(owner="owner-one", generation=1, **headers):
    return {"Authorization": f"Bearer {owner}", "X-Sync-Generation": str(generation), **headers}


def activate(service, enable=True, generation=0):
    return service.put(f"{BASE}/consent", headers=auth(), json={"enabled": enable, "generation": generation})


def track(seconds, distance):
    return json.dumps([{"at": EPOCH + seconds * 1000, "lat": -6.24, "lon": 106.80, "accuracy": 7, "segment": 0,
                        "metres": distance, "movingMs": distance * 500}]).encode()


def manifest(*chunks):
    return {"metadata": META if chunks else {**META, "source": "duration", "metres": 0},
            "chunks": [hashlib.sha256(chunk).hexdigest() for chunk in chunks]}


def put_chunk(service, item, ordinal, chunk, **params):
    return service.put(f"{item}/chunks/{ordinal}", content=chunk, headers=auth(**params, **{"Content-Type": "application/json"}))


def test_track_retries_publish_once_and_owner_read_is_fenced(service):
    item = f"{BASE}/{uuid4()}"
    first, second = track(15, 0), track(65, 100)
    content = manifest(first, second)
    assert service.get(BASE).status_code == 401
    assert service.get(BASE, headers=auth("old-core")).status_code == 503
    assert service.put(f"{item}/manifest", json=content, headers=auth()).status_code == 403
    assert activate(service).json() == {"generation": 1, "enabled": True}
    assert activate(service).json() == {"generation": 1, "enabled": True}
    assert service.put(f"{item}/manifest", json=content, headers=auth()).json()["state"] == "uploading"
    assert service.get(BASE, headers=auth()).json()["items"] == []
    assert service.get(f"{item}/chunks/0", headers=auth()).status_code == 404
    assert service.post(f"{item}/commit", headers=auth()).status_code == 409
    assert put_chunk(service, item, 0, second).status_code == 409
    assert put_chunk(service, item, 1, second).status_code == 204
    assert put_chunk(service, item, 0, first).status_code == 204
    committed = service.post(f"{item}/commit", headers=auth()).json()
    assert committed["revision"] == 1 and committed["state"] == "ready"
    assert service.post(f"{item}/commit", headers=auth()).json() == committed
    assert service.put(f"{item}/manifest", json=content, headers=auth()).json() == committed
    assert put_chunk(service, item, 1, second).status_code == 204
    assert service.get(BASE, headers=auth()).json()["items"] == [committed]
    chunk = service.get(f"{item}/chunks/1", headers=auth())
    assert chunk.content == second and chunk.headers["x-chunk-sha256"] == content["chunks"][1]
    assert chunk.headers["cache-control"] == "no-store"
    assert service.get(BASE, headers=auth("owner-two")).json()["items"] == []
    assert service.get(item, headers=auth("owner-two")).status_code == 404
    assert service.get(f"{item}/chunks/1", headers=auth("owner-two")).status_code == 404
    assert service.delete(item, headers=auth("owner-two", **{"X-Activity-Revision": "1"})).status_code == 404


def test_conflicts_opt_out_and_tombstones_block_stale_retries(service):
    item = f"{BASE}/{uuid4()}"
    content = manifest()
    activate(service)
    service.put(f"{item}/manifest", json=content, headers=auth())
    service.post(f"{item}/commit", headers=auth())
    updated = service.patch(item, headers=auth(), json={"title": "Evening ride", "revision": 1})
    assert updated.json()["revision"] == 2
    assert service.patch(item, headers=auth(), json={"title": "Concurrent edit", "revision": 1}).status_code == 409
    assert service.delete(item, headers=auth(**{"X-Activity-Revision": "1"})).status_code == 409
    assert activate(service, False, 1).json() == {"enabled": False, "generation": 2}
    assert service.put(f"{item}/manifest", json=content, headers=auth()).status_code == 403
    assert activate(service, True, 2).json() == {"enabled": True, "generation": 3}
    assert service.put(f"{item}/manifest", json=content, headers=auth()).status_code == 409
    for _ in range(2):
        assert service.delete(item, headers=auth(generation=3, **{"X-Activity-Revision": "2"})).status_code == 204
    deleted = service.get(item, headers=auth()).json()
    assert deleted["state"] == "deleted" and deleted["revision"] == 3 and deleted["metadata"] is None
    assert service.put(f"{item}/manifest", json=content, headers=auth(generation=3)).status_code == 409
    before_first_upload = f"{BASE}/{uuid4()}"
    assert service.delete(before_first_upload, headers=auth(**{"X-Activity-Revision": "0"})).status_code == 204
    assert service.put(f"{before_first_upload}/manifest", json=content, headers=auth(generation=3)).status_code == 409


def test_chunk_bounds_corruption_and_cross_chunk_order(service):
    activate(service)
    item = f"{BASE}/{uuid4()}"
    first, second = track(30, 100), track(15, 0)
    service.put(f"{item}/manifest", json=manifest(first, second), headers=auth())
    assert put_chunk(service, item, 0, b" " * (MAX_CHUNK_BYTES + 1)).status_code == 413
    assert put_chunk(service, item, 0, b"[{}]").status_code == 422
    assert put_chunk(service, item, 0, first).status_code == 204
    assert put_chunk(service, item, 1, second).status_code == 204
    assert service.post(f"{item}/commit", headers=auth()).status_code == 422
    assert service.get(BASE, headers=auth()).json()["items"] == []
    assert service.delete(item, headers=auth(**{"X-Activity-Revision": "0"})).status_code == 204
    assert put_chunk(service, item, 1, second).status_code == 409
