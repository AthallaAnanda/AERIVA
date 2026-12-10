"""Gated follower-only community. This database never contains activity traces."""
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import Field

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS community_profile (
  owner TEXT PRIMARY KEY, public_id TEXT UNIQUE NOT NULL, alias TEXT NOT NULL, enabled INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS community_follow (
  viewer TEXT NOT NULL, author TEXT NOT NULL, approved INTEGER NOT NULL, PRIMARY KEY(viewer,author)
);
CREATE INDEX IF NOT EXISTS community_incoming ON community_follow(author,viewer);
CREATE TABLE IF NOT EXISTS community_block (actor TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(actor,target));
CREATE TABLE IF NOT EXISTS community_mute (actor TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(actor,target));
CREATE TABLE IF NOT EXISTS community_card (
  owner TEXT NOT NULL, client_id TEXT NOT NULL, id TEXT UNIQUE NOT NULL, state TEXT NOT NULL,
  sport TEXT, distance100m INTEGER, minutes INTEGER, theme TEXT, PRIMARY KEY(owner,client_id)
);
CREATE TABLE IF NOT EXISTS community_report (
  id TEXT PRIMARY KEY, author TEXT NOT NULL, reporter TEXT NOT NULL, card TEXT NOT NULL,
  reason TEXT NOT NULL, state TEXT NOT NULL, moderator TEXT, UNIQUE(reporter,card)
);
CREATE TABLE IF NOT EXISTS community_kudos (card TEXT NOT NULL, viewer TEXT NOT NULL, PRIMARY KEY(card,viewer));
CREATE INDEX IF NOT EXISTS community_given_kudos ON community_kudos(viewer,card);
"""

SPORT = Literal["Road running", "Trail running", "Cycling", "Brisk walking", "Hiking", "Indoor running",
                "Indoor cycling", "Swimming", "Basketball", "Futsal", "Tennis", "Badminton", "Other sport"]
NOT_BLOCKED = """NOT EXISTS (SELECT 1 FROM community_block b WHERE
  (b.actor=:viewer AND b.target=c.owner) OR (b.target=:viewer AND b.actor=c.owner))"""
VISIBLE = f"""p.enabled=1 AND c.state='published' AND (
  c.owner=:viewer OR (
    EXISTS(SELECT 1 FROM community_follow f WHERE f.viewer=:viewer AND f.author=c.owner AND f.approved=1)
    AND {NOT_BLOCKED}
    AND NOT EXISTS(SELECT 1 FROM community_mute m WHERE m.actor=:viewer AND m.target=c.owner)
  )
)"""


def install_community(app, db, owner_type, decode, body_model, moderators):
    class Profile(body_model):
        alias: Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_. -]{1,23}$")]
        consent: Literal["approved-followers-v1"]

    class Card(body_model):
        audience: Literal["approved-followers"]
        sport: SPORT
        distance100m: Annotated[int | None, Field(ge=0, le=10_000)]
        minutes: Annotated[int, Field(ge=1, le=1440)]
        theme: Literal["sun", "night"]

    class Report(body_model):
        reason: Literal["privacy", "abuse", "spam", "misleading"]

    class Resolution(body_model):
        action: Literal["hide", "dismiss"]

    prefix = "/api/v1/community"

    def profile(conn, owner, live=True):
        row = conn.execute("SELECT * FROM community_profile WHERE owner=?", (owner,)).fetchone()
        if live and (row is None or not row["enabled"]):
            raise HTTPException(409, "Join the follower-only community first.")
        return row

    def public_profile(row):
        return {"id": row["public_id"], "alias": row["alias"]} if row and row["enabled"] else None

    def resolve(conn, identifier, viewer, live=True):
        row = conn.execute("SELECT * FROM community_profile WHERE public_id=?", (str(identifier),)).fetchone()
        if row is None or row["owner"] == viewer or (live and not row["enabled"]):
            raise HTTPException(404, "Member not found.")
        return row["owner"]

    def blocked(conn, a, b):
        return conn.execute("SELECT 1 FROM community_block WHERE (actor=? AND target=?) OR (actor=? AND target=?)",
                            (a, b, b, a)).fetchone()

    def no_content():
        return Response(status_code=204)

    def cap(conn, sql, args, maximum):
        if conn.execute(sql, args).fetchone()[0] >= maximum:
            raise HTTPException(429, "Community limit reached.")

    def card_view(row):
        return {"id": row["id"], "alias": row["alias"], "sport": row["sport"], "minutes": row["minutes"],
                "distance100m": row["distance100m"], "theme": row["theme"], "provenance": "self-reported"}

    def kudos_view(conn, row, owner):
        votes = conn.execute("""SELECT count(*) AS total,
          coalesce(max(k.viewer=?),0) AS given
          FROM community_kudos k JOIN community_follow f ON f.viewer=k.viewer AND f.author=? AND f.approved=1
          JOIN community_profile p ON p.owner=k.viewer AND p.enabled=1
          WHERE k.card=? AND NOT EXISTS (
            SELECT 1 FROM community_block b WHERE (b.actor=k.viewer AND b.target=f.author) OR (b.target=k.viewer AND b.actor=f.author)
          )""", (owner, row["owner"], row["id"])).fetchone()
        return {"kudos": votes["total"], "gaveKudos": bool(votes["given"])}

    def clear_mutual_kudos(conn, a, b):
        conn.execute("""DELETE FROM community_kudos WHERE
          (viewer=? AND card IN (SELECT id FROM community_card WHERE owner=?))
          OR (viewer=? AND card IN (SELECT id FROM community_card WHERE owner=?))""", (a,b,b,a))

    @app.get(f"{prefix}/me")
    def get_me(owner: owner_type):
        with db.transaction() as conn:
            p = public_profile(profile(conn, owner, live=False))
            if p is None:
                return {"profile": None, "incoming": [], "following": [], "muted": [], "blocked": []}
            def edges(where, join_on):
                rows = conn.execute(f"""SELECT p.public_id,p.alias,f.approved FROM community_follow f
                  JOIN community_profile p ON {join_on} WHERE {where} AND p.enabled=1 ORDER BY p.alias,p.public_id LIMIT 100""", (owner,))
                return [{"id": row["public_id"], "alias": row["alias"], "approved": bool(row["approved"])} for row in rows]

            result = {"profile": p, "incoming": edges("f.author=?", "p.owner=f.viewer"),
                      "following": edges("f.viewer=?", "p.owner=f.author")}
            for key, table in (("muted", "community_mute"), ("blocked", "community_block")):
                rows = conn.execute(f"""SELECT p.public_id,p.alias FROM {table} m
                    JOIN community_profile p ON p.owner=m.target WHERE m.actor=? ORDER BY p.alias,p.public_id LIMIT 100""", (owner,))
                result[key] = [{"id": row["public_id"], "alias": row["alias"]} for row in rows]
            return result

    @app.put(f"{prefix}/me")
    async def put_me(request: Request, owner: owner_type):
        data = await decode(request, Profile)

        def write():
            with db.transaction(write=True) as conn:
                conn.execute("""INSERT INTO community_profile VALUES(?,?,?,1)
                  ON CONFLICT(owner) DO UPDATE SET alias=excluded.alias,enabled=1""", (owner, str(uuid4()), data.alias))
                return public_profile(profile(conn, owner))
        return await run_in_threadpool(write)

    @app.delete(f"{prefix}/me", status_code=204)
    def leave(owner: owner_type):
        with db.transaction(write=True) as conn:
            conn.execute("UPDATE community_profile SET enabled=0,alias='Former member' WHERE owner=?", (owner,))
            conn.execute("""UPDATE community_card SET state='revoked',sport=NULL,distance100m=NULL,minutes=NULL,theme=NULL
                            WHERE owner=?""", (owner,))
            conn.execute("DELETE FROM community_follow WHERE viewer=? OR author=?", (owner, owner))
            conn.execute("DELETE FROM community_mute WHERE actor=? OR target=?", (owner, owner))
            conn.execute("DELETE FROM community_kudos WHERE viewer=? OR card IN (SELECT id FROM community_card WHERE owner=?)", (owner, owner))
        return no_content()

    @app.put(f"{prefix}/following/{{identifier}}", status_code=204)
    def request_follow(identifier: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            profile(conn, owner)
            author = resolve(conn, identifier, owner)
            if blocked(conn, owner, author):
                raise HTTPException(404, "Member not found.")
            if not conn.execute("SELECT 1 FROM community_follow WHERE viewer=? AND author=?", (owner, author)).fetchone():
                cap(conn, "SELECT count(*) FROM community_follow WHERE viewer=?", (owner,), 100)
                cap(conn, "SELECT count(*) FROM community_follow WHERE author=?", (author,), 100)
                conn.execute("INSERT INTO community_follow VALUES(?,?,0)", (owner, author))
        return no_content()

    @app.delete(f"{prefix}/following/{{identifier}}", status_code=204)
    def stop_follow(identifier: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            target = resolve(conn, identifier, owner, live=False)
            conn.execute("DELETE FROM community_follow WHERE viewer=? AND author=?", (owner, target))
            conn.execute("""DELETE FROM community_kudos WHERE viewer=?
                            AND card IN (SELECT id FROM community_card WHERE owner=?)""", (owner, target))
        return no_content()

    @app.put(f"{prefix}/followers/{{identifier}}", status_code=204)
    def approve(identifier: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            profile(conn, owner)
            viewer = resolve(conn, identifier, owner)
            if blocked(conn, owner, viewer) or not conn.execute("UPDATE community_follow SET approved=1 WHERE viewer=? AND author=?",
                                                                (viewer, owner)).rowcount:
                raise HTTPException(404, "Follow request not found.")
        return no_content()

    @app.delete(f"{prefix}/followers/{{identifier}}", status_code=204)
    def remove_follower(identifier: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            viewer = resolve(conn, identifier, owner, live=False)
            conn.execute("DELETE FROM community_follow WHERE viewer=? AND author=?", (viewer, owner))
            conn.execute("""DELETE FROM community_kudos WHERE viewer=?
                            AND card IN (SELECT id FROM community_card WHERE owner=?)""", (viewer, owner))
        return no_content()

    @app.put(f"{prefix}/restrictions/{{relation}}/{{identifier}}", status_code=204)
    def restrict(relation: Literal["block", "mute"], identifier: UUID, owner: owner_type):
        table = "community_block" if relation == "block" else "community_mute"
        with db.transaction(write=True) as conn:
            profile(conn, owner)
            target = resolve(conn, identifier, owner)
            if not conn.execute(f"SELECT 1 FROM {table} WHERE actor=? AND target=?", (owner, target)).fetchone():
                cap(conn, f"SELECT count(*) FROM {table} WHERE actor=?", (owner,), 100)
                conn.execute(f"INSERT INTO {table} VALUES(?,?)", (owner, target))
            if relation == "block":
                conn.execute("DELETE FROM community_follow WHERE (viewer=? AND author=?) OR (viewer=? AND author=?)",
                             (owner, target, target, owner))
                clear_mutual_kudos(conn, owner, target)
        return no_content()

    @app.delete(f"{prefix}/restrictions/{{relation}}/{{identifier}}", status_code=204)
    def unrestrict(relation: Literal["block", "mute"], identifier: UUID, owner: owner_type):
        table = "community_block" if relation == "block" else "community_mute"
        with db.transaction(write=True) as conn:
            conn.execute(f"DELETE FROM {table} WHERE actor=? AND target=?", (owner, resolve(conn, identifier, owner, live=False)))
        return no_content()

    @app.get(f"{prefix}/publications")
    def mine(owner: owner_type):
        with db.transaction() as conn:
            rows = conn.execute("""SELECT c.*,p.alias FROM community_card c JOIN community_profile p ON p.owner=c.owner
                                   WHERE c.owner=? AND c.state IN ('published','hidden') ORDER BY c.rowid DESC LIMIT 100""", (owner,))
            return [{"clientId": row["client_id"], "state": row["state"], **card_view(row)} for row in rows]

    @app.put(f"{prefix}/publications/{{client_id}}")
    async def publish(client_id: UUID, request: Request, owner: owner_type):
        data = await decode(request, Card)
        key = str(client_id)

        def write():
            with db.transaction(write=True) as conn:
                p = profile(conn, owner)
                prior = conn.execute("SELECT * FROM community_card WHERE owner=? AND client_id=?", (owner, key)).fetchone()
                if prior:
                    old = tuple(prior[k] for k in ("sport", "distance100m", "minutes", "theme"))
                    if prior["state"] != "published" or old != (data.sport, data.distance100m, data.minutes, data.theme):
                        raise HTTPException(409, "This publication cannot be replaced or restored.")
                    return {"id": prior["id"], "state": prior["state"]}
                cap(conn, "SELECT count(*) FROM community_card WHERE owner=?", (owner,), 500)
                cap(conn, "SELECT count(*) FROM community_card WHERE owner=? AND state IN ('published','hidden')", (owner,), 100)
                public_id = str(uuid4())
                conn.execute("INSERT INTO community_card VALUES(?,?,?,'published',?,?,?,?)",
                             (p["owner"], key, public_id, data.sport, data.distance100m, data.minutes, data.theme))
                return {"id": public_id, "state": "published"}
        return await run_in_threadpool(write)

    @app.delete(f"{prefix}/publications/{{client_id}}", status_code=204)
    def revoke(client_id: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            profile(conn, owner, live=False)
            key = str(client_id)
            if not conn.execute("SELECT 1 FROM community_card WHERE owner=? AND client_id=?", (owner, key)).fetchone():
                cap(conn, "SELECT count(*) FROM community_card WHERE owner=?", (owner,), 500)
            conn.execute("""INSERT INTO community_card(owner,client_id,id,state) VALUES(?,?,?,'revoked')
                 ON CONFLICT(owner,client_id) DO UPDATE SET state='revoked',sport=NULL,distance100m=NULL,minutes=NULL,theme=NULL""",
                         (owner, key, str(uuid4())))
            conn.execute("DELETE FROM community_kudos WHERE card IN (SELECT id FROM community_card WHERE owner=? AND client_id=?)",
                         (owner, key))
        return no_content()

    @app.get(f"{prefix}/feed")
    def feed(owner: owner_type):
        with db.transaction() as conn:
            profile(conn, owner)
            rows = conn.execute(f"""SELECT c.*,p.alias,p.public_id FROM community_card c JOIN community_profile p ON p.owner=c.owner
                                    WHERE {VISIBLE} ORDER BY c.rowid DESC LIMIT 50""", {"viewer": owner})
            return [{**card_view(row), **kudos_view(conn, row, owner), "author": row["public_id"], "mine": row["owner"] == owner}
                    for row in rows]

    def visible_card(conn, card_id, owner):
        row = conn.execute(f"""SELECT c.*,p.alias FROM community_card c JOIN community_profile p ON p.owner=c.owner
                               WHERE c.id=:id AND {VISIBLE}""", {"id": str(card_id), "viewer": owner}).fetchone()
        if row is None:
            raise HTTPException(404, "Card not found.")
        return row

    @app.get(f"{prefix}/cards/{{card_id}}")
    def get_card(card_id: UUID, owner: owner_type):
        with db.transaction() as conn:
            profile(conn, owner)
            return card_view(visible_card(conn, card_id, owner))

    @app.put(f"{prefix}/cards/{{card_id}}/kudos", status_code=204)
    def give_kudos(card_id: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            profile(conn, owner)
            card = visible_card(conn, card_id, owner)
            if card["owner"] == owner:
                raise HTTPException(400, "You cannot react to your own card.")
            if not conn.execute("SELECT 1 FROM community_kudos WHERE card=? AND viewer=?", (str(card_id), owner)).fetchone():
                cap(conn, "SELECT count(*) FROM community_kudos WHERE viewer=?", (owner,), 500)
                conn.execute("INSERT INTO community_kudos VALUES(?,?)", (str(card_id), owner))
        return no_content()

    @app.delete(f"{prefix}/cards/{{card_id}}/kudos", status_code=204)
    def undo_kudos(card_id: UUID, owner: owner_type):
        with db.transaction(write=True) as conn:
            conn.execute("DELETE FROM community_kudos WHERE card=? AND viewer=?", (str(card_id), owner))
        return no_content()

    @app.put(f"{prefix}/cards/{{card_id}}/report", status_code=204)
    async def report(card_id: UUID, request: Request, owner: owner_type):
        data = await decode(request, Report)

        def write():
            with db.transaction(write=True) as conn:
                profile(conn, owner)
                card = visible_card(conn, card_id, owner)
                if card["owner"] == owner:
                    raise HTTPException(400, "Withdraw your own card instead.")
                if conn.execute("SELECT 1 FROM community_report WHERE reporter=? AND card=?", (owner, card["id"])).fetchone():
                    return
                cap(conn, "SELECT count(*) FROM community_report WHERE reporter=? AND state='open'", (owner,), 30)
                conn.execute("INSERT INTO community_report VALUES(?,?,?,?,?,'open',NULL)",
                             (str(uuid4()), card["owner"], owner, card["id"], data.reason))
        await run_in_threadpool(write)
        return no_content()

    def check_moderator(owner):
        if owner not in moderators:
            raise HTTPException(403, "Community moderator access required.")

    @app.get(f"{prefix}/reports")
    def reports(owner: owner_type):
        check_moderator(owner)
        with db.transaction() as conn:
            return [dict(row) for row in conn.execute("""SELECT r.id,r.card,r.reason,r.state,c.sport,c.minutes,c.distance100m,c.state AS card_state
              FROM community_report r JOIN community_card c ON c.id=r.card WHERE r.state='open' ORDER BY r.rowid LIMIT 100""")]

    @app.patch(f"{prefix}/reports/{{report_id}}", status_code=204)
    async def resolve_report(report_id: UUID, request: Request, owner: owner_type):
        check_moderator(owner)
        data = await decode(request, Resolution)

        def write():
            with db.transaction(write=True) as conn:
                row = conn.execute("SELECT card,state FROM community_report WHERE id=?", (str(report_id),)).fetchone()
                if not row:
                    raise HTTPException(404, "Report not found.")
                if row["state"] != "open":
                    if row["state"] != data.action:
                        raise HTTPException(409, "The report was already resolved.")
                    return
                if data.action == "hide":
                    conn.execute("UPDATE community_card SET state='hidden' WHERE id=? AND state='published'", (row["card"],))
                conn.execute("UPDATE community_report SET state=?,moderator=? WHERE id=?", (data.action, owner, str(report_id)))
        await run_in_threadpool(write)
        return no_content()
