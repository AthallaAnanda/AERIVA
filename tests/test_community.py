import sqlite3
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from activity_service.main import create_app

BASE = "/api/v1/community"
CARD = {"sport": "Cycling", "audience": "approved-followers", "minutes": 48, "distance100m": 95, "theme": "sun"}


def auth(user):
    return {"Authorization": f"Bearer {user}"}


@pytest.fixture
def service(tmp_path, monkeypatch):
    monkeypatch.setenv("AERIVA_BASE_URL", "https://core.example.org")
    def core(req):
        assert req.url.path == "/api/v1/auth/me"
        key = req.headers.get("authorization")
        if key == "Bearer old":
            return httpx.Response(200, json={"id": 1})
        if key in {"Bearer a", "Bearer b", "Bearer c", "Bearer d"}:
            return httpx.Response(200, json={"id": 1, "recording_id": key[-1] * 64, "email": "private@example.org"})
        return httpx.Response(401)
    social = tmp_path / "social.db"
    app = create_app(tmp_path / "private.db", httpx.MockTransport(core), community_database=social, moderators=["d" * 64])
    with TestClient(app) as client:
        yield client, social


def join(client, user):
    return client.put(f"{BASE}/me", json={"alias": f"Member {user}", "consent": "approved-followers-v1"}, headers=auth(user)).json()["id"]


def test_invite_does_not_grant_read_until_approved_and_blocks_revoke_both_views(service):
    client, _ = service
    a, b = join(client, "a"), join(client, "b")
    join(client, "c")
    publication = f"{BASE}/publications/{uuid4()}"
    assert client.put(publication, json={**CARD, "points": [{"lat": -6, "lon": 107}]}, headers=auth("a")).status_code == 422
    card = client.put(publication, json=CARD, headers=auth("a")).json()
    card_url = f"{BASE}/cards/{card['id']}"
    assert client.put(publication, json=CARD, headers=auth("a")).json() == card
    assert client.get(card_url).status_code == 401
    assert client.get(card_url, headers=auth("old")).status_code == 503
    assert client.get(card_url, headers=auth("b")).status_code == 404
    assert client.put(f"{BASE}/following/{a}", headers=auth("b")).status_code == 204
    assert client.get(f"{BASE}/feed", headers=auth("b")).json() == []
    assert client.put(f"{BASE}/followers/{b}", headers=auth("a")).status_code == 204
    fetched = client.get(card_url, headers=auth("b"))
    assert fetched.status_code == 200
    assert fetched.headers["cache-control"] == "no-store"
    assert fetched.json() == {
        "id": card["id"], "alias": "Member a", "sport": "Cycling", "minutes": 48,
        "distance100m": 95, "theme": "sun", "provenance": "self-reported",
    }
    assert client.get(card_url, headers=auth("c")).status_code == 404
    assert client.put(f"{BASE}/restrictions/mute/{a}", headers=auth("b")).status_code == 204
    assert client.get(card_url, headers=auth("b")).status_code == 404
    assert client.delete(f"{BASE}/restrictions/mute/{a}", headers=auth("b")).status_code == 204
    assert client.get(card_url, headers=auth("b")).status_code == 200
    assert client.put(f"{BASE}/restrictions/block/{b}", headers=auth("a")).status_code == 204
    assert client.get(card_url, headers=auth("b")).status_code == 404
    assert client.get(f"{BASE}/feed", headers=auth("b")).json() == []
    assert client.put(f"{BASE}/following/{a}", headers=auth("b")).status_code == 404
    assert client.delete(f"{BASE}/restrictions/block/{b}", headers=auth("a")).status_code == 204
    assert client.get(card_url, headers=auth("b")).status_code == 404


def test_withdraw_and_leave_beat_old_publish_retries_and_erase_the_projection(service):
    client, social = service
    a, b = join(client, "a"), join(client, "b")
    client.put(f"{BASE}/following/{a}", headers=auth("b"))
    client.put(f"{BASE}/followers/{b}", headers=auth("a"))
    publication = f"{BASE}/publications/{uuid4()}"
    card_url = f"{BASE}/cards/{client.put(publication, json=CARD, headers=auth('a')).json()['id']}"
    assert client.get(card_url, headers=auth("b")).status_code == 200
    assert client.delete(publication, headers=auth("b")).status_code == 204  # Only a tombstone for b.
    assert client.get(card_url, headers=auth("b")).status_code == 200
    assert client.delete(publication, headers=auth("a")).status_code == 204
    assert client.delete(publication, headers=auth("a")).status_code == 204
    assert client.get(card_url, headers=auth("b")).status_code == 404
    assert client.put(publication, json=CARD, headers=auth("a")).status_code == 409
    pending = f"{BASE}/publications/{uuid4()}"
    client.delete(pending, headers=auth("a"))
    assert client.put(pending, json=CARD, headers=auth("a")).status_code == 409
    another = f"{BASE}/publications/{uuid4()}"
    another_id = client.put(another, json=CARD, headers=auth("a")).json()["id"]
    assert client.delete(f"{BASE}/me", headers=auth("a")).status_code == 204
    assert client.get(f"{BASE}/cards/{another_id}", headers=auth("b")).status_code == 404
    join(client, "a")
    assert client.put(another, json=CARD, headers=auth("a")).status_code == 409
    assert client.get(f"{BASE}/feed", headers=auth("b")).json() == []
    with sqlite3.connect(social) as conn:
        assert conn.execute("SELECT DISTINCT state,sport,distance100m,minutes,theme FROM community_card").fetchall() == [
            ("revoked", None, None, None, None),
        ]
        assert conn.execute("SELECT count(*) FROM sqlite_master WHERE name IN ('activity','chunk')").fetchone()[0] == 0


def test_only_visible_cards_can_be_reported_and_only_a_moderator_can_hide_them(service):
    client, _ = service
    a, b = join(client, "a"), join(client, "b")
    publication = f"{BASE}/publications/{uuid4()}"
    card = client.put(publication, json=CARD, headers=auth("a")).json()["id"]
    report = f"{BASE}/cards/{card}/report"
    assert client.put(report, json={"reason": "privacy"}, headers=auth("b")).status_code == 404
    client.put(f"{BASE}/following/{a}", headers=auth("b"))
    client.put(f"{BASE}/followers/{b}", headers=auth("a"))
    for _ in range(2):
        assert client.put(report, json={"reason": "privacy"}, headers=auth("b")).status_code == 204
    assert client.get(f"{BASE}/reports", headers=auth("b")).status_code == 403
    result = client.get(f"{BASE}/reports", headers=auth("d")).json()
    assert len(result) == 1 and result[0]["reason"] == "privacy"
    resolve = f"{BASE}/reports/{result[0]['id']}"
    assert client.patch(resolve, json={"action": "hide"}, headers=auth("a")).status_code == 403
    assert client.patch(resolve, json={"action": "hide"}, headers=auth("d")).status_code == 204
    assert client.get(f"{BASE}/cards/{card}", headers=auth("b")).status_code == 404
    assert client.get(f"{BASE}/publications", headers=auth("a")).json()[0]["state"] == "hidden"
    assert client.put(publication, json=CARD, headers=auth("a")).status_code == 409
    assert client.get(f"{BASE}/reports", headers=auth("d")).json() == []


def test_community_no_routes_when_disabled_and_never_reuses_the_trace_database(tmp_path):
    path = tmp_path / "private.db"
    with TestClient(create_app(path)) as client:
        assert client.get(f"{BASE}/feed").status_code == 404
    with pytest.raises(ValueError, match="separate database"):
        create_app(path, community_database=path)


def test_kudos_are_idempotent_and_do_not_reappear_after_follow_access_is_removed(service):
    client, _ = service
    a, b = join(client, "a"), join(client, "b")
    card = client.put(f"{BASE}/publications/{uuid4()}", json=CARD, headers=auth("a")).json()["id"]
    route = f"{BASE}/cards/{card}/kudos"
    assert client.put(route, headers=auth("b")).status_code == 404
    assert client.put(route, headers=auth("a")).status_code == 400
    client.put(f"{BASE}/following/{a}", headers=auth("b"))
    client.put(f"{BASE}/followers/{b}", headers=auth("a"))
    for _ in range(2):
        assert client.put(route, headers=auth("b")).status_code == 204
    assert client.get(f"{BASE}/feed", headers=auth("b")).json()[0]["gaveKudos"] is True
    assert client.get(f"{BASE}/feed", headers=auth("a")).json()[0]["kudos"] == 1
    client.delete(f"{BASE}/followers/{b}", headers=auth("a"))
    assert client.get(f"{BASE}/feed", headers=auth("a")).json()[0]["kudos"] == 0
    client.put(f"{BASE}/following/{a}", headers=auth("b"))
    client.put(f"{BASE}/followers/{b}", headers=auth("a"))
    assert client.get(f"{BASE}/feed", headers=auth("b")).json()[0]["gaveKudos"] is False
