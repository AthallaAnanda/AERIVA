"""Private activity sync contract. Run outside STB, separately from partner traffic."""
import hashlib
import json
import os
import re
import sqlite3
from contextlib import asynccontextmanager
from typing import Annotated, Literal, TypeVar
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, model_validator

from app.platform import Database
from integration.preview import Partners
from .route_air import install_route_air
from . import community

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS consent (
    owner TEXT PRIMARY KEY, generation INTEGER NOT NULL, enabled INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
    owner TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
    state TEXT NOT NULL, metadata TEXT, manifest TEXT, intent TEXT,
    PRIMARY KEY (owner,id)
);
CREATE TABLE IF NOT EXISTS chunk (
    owner TEXT NOT NULL, id TEXT NOT NULL, ordinal INTEGER NOT NULL, body BLOB NOT NULL, digest TEXT NOT NULL,
    PRIMARY KEY (owner,id,ordinal), FOREIGN KEY (owner,id) REFERENCES activity(owner,id)
);
"""
MAX_CHUNK_BYTES = 192 * 1024
MAX_OWNER_TRACE_BYTES = 128 * 1024 * 1024
MAX_ACTIVITY_ROWS = 2000
Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
Millis = Annotated[int, Field(ge=0, le=4_134_000_000_000)]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True, allow_inf_nan=False)


class ConsentChange(Body):
    generation: Annotated[int, Field(ge=0)]
    enabled: bool


class Marker(Body):
    metres: Annotated[float, Field(ge=0)]
    movingMs: Annotated[float, Field(ge=0)]
    activeMs: Annotated[float, Field(ge=0)]


class Metadata(Body):
    title: Annotated[str, Field(min_length=1, max_length=100)]
    sport: Annotated[str, Field(min_length=1, max_length=80)]
    source: Literal["gps", "duration", "manual", "legacy"]
    startedAt: Millis
    endedAt: Millis
    elapsedMs: Annotated[float, Field(gt=0, le=31 * 86400000)]
    activeMs: Annotated[float, Field(ge=0)]
    movingMs: Annotated[float, Field(ge=0)]
    metres: Annotated[float, Field(ge=0)]
    gaps: Annotated[int, Field(ge=0)]
    laps: list[Marker] = Field(default_factory=list, max_length=1000)
    splits: list[Marker] = Field(default_factory=list, max_length=2000)

    @model_validator(mode="after")
    def times(self):
        if self.startedAt > self.endedAt or self.activeMs > self.elapsedMs:
            raise ValueError("Invalid recording interval.")
        return self


class Manifest(Body):
    metadata: Metadata
    chunks: list[Digest] = Field(max_length=64)

    @model_validator(mode="after")
    def trace_source(self):
        if bool(self.chunks) != (self.metadata.source == "gps"):
            raise ValueError("Track chunks must match the recording source.")
        return self


class Edit(Body):
    revision: Annotated[int, Field(ge=1)]
    title: Annotated[str, Field(min_length=1, max_length=100)]


class TrackPoint(Body):
    at: Millis
    lat: Annotated[float, Field(ge=-90, le=90)]
    lon: Annotated[float, Field(ge=-180, le=180)]
    accuracy: Annotated[float | None, Field(ge=0)]
    altitude: float | None = None
    segment: Annotated[int, Field(ge=0)]
    metres: Annotated[float, Field(ge=0)]
    movingMs: Annotated[float, Field(ge=0)]


Points = TypeAdapter(Annotated[list[TrackPoint], Field(min_length=1, max_length=2000)])
T = TypeVar("T", bound=Body)


async def capped_body(request, limit):
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Expected application/json.")
    data = bytearray()
    async for part in request.stream():
        if len(data) + len(part) > limit:
            raise HTTPException(413, "Payload exceeds limit.")
        data.extend(part)
    return bytes(data)


async def decode(request: Request, model: type[T], limit=16 * 1024) -> T:
    try:
        return model.model_validate_json(await capped_body(request, limit))
    except ValidationError as exc:
        raise HTTPException(422, "Invalid request payload.") from exc


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_data(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"))


def consent_row(conn, owner):
    row = conn.execute("SELECT enabled,generation FROM consent WHERE owner=?", (owner,)).fetchone()
    return {"enabled": bool(row["enabled"]), "generation": row["generation"]} if row else {"enabled": False, "generation": 0}


def check_consent(conn, owner, generation):
    actual = consent_row(conn, owner)
    if not actual["enabled"]:
        raise HTTPException(403, "Sync is not enabled.")
    if actual["generation"] != generation:
        raise HTTPException(409, "Sync consent changed. Refresh before retrying.")


def activity_row(conn, owner, activity_id):
    row = conn.execute("SELECT * FROM activity WHERE owner=? AND id=?", (owner, activity_id)).fetchone()
    if not row:
        raise HTTPException(404, "Activity not found.")
    return row


def check_quota(conn, owner):
    if conn.execute("SELECT count(*) FROM activity WHERE owner=?", (owner,)).fetchone()[0] >= MAX_ACTIVITY_ROWS:
        raise HTTPException(413, "Activity quota reached.")


def view(row):
    return {"id": row["id"], "revision": row["revision"], "state": row["state"],
            "metadata": json.loads(row["metadata"]) if row["metadata"] is not None else None,
            "chunks": json.loads(row["manifest"]) if row["manifest"] is not None else []}


def check_order(points, previous=None):
    for point in points:
        if previous and (point.segment < previous.segment
                         or (point.segment == previous.segment and point.at <= previous.at)
                         or point.metres < previous.metres or point.movingMs < previous.movingMs):
            raise HTTPException(422, "Track point order is invalid.")
        previous = point
    return previous


def create_app(database_path, transport=None, cams_enabled=False, community_database=None, moderators=(), **route_air_options):
    db = Database(database_path)
    if community_database is not None and os.path.realpath(community_database) == os.path.realpath(database_path):
        raise ValueError("Community requires a separate database from private activity uploads.")
    social_db = Database(community_database) if community_database is not None else None

    @asynccontextmanager
    async def lifespan(app):
        with db.transaction() as conn:
            conn.executescript(SCHEMA)
        if social_db:
            with social_db.transaction() as conn:
                conn.executescript(community.SCHEMA)
        async with httpx.AsyncClient(transport=transport, trust_env=False, follow_redirects=False,
                                     limits=httpx.Limits(max_connections=16)) as http:
            app.state.http = http
            yield

    app = FastAPI(title="AERIVA Private Activity Service", lifespan=lifespan)
    bearer = HTTPBearer(auto_error=False)

    async def core_profile(request: Request, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        denied = HTTPException(401, "AERIVA sign-in required.", {"WWW-Authenticate": "Bearer"})
        if auth is None:
            raise denied
        result = await Partners(request.app.state.http, aeriva_bearer=auth.credentials).get("AERIVA", "/api/v1/auth/me")
        if result.get("http_status") in (401, 403):
            raise denied
        if result["status"] != "available":
            raise HTTPException(503, "Core sign-in could not be verified.")
        return result["data"]

    def stable_owner(profile):
        value = profile.get("recording_id")
        return value if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) else None

    def identity(profile: Annotated[dict, Depends(core_profile)]):
        owner = stable_owner(profile)
        if not owner:
            raise HTTPException(503, "Verified recording identity is unavailable.")
        return owner

    def route_budget(profile: Annotated[dict, Depends(core_profile)]):
        owner = stable_owner(profile)
        if owner:
            return owner
        account_id = profile.get("id")
        # Old Core IDs can pace anonymous model lookups. They never grant access to private data.
        if type(account_id) is int and account_id > 0:
            return f"core-budget:{account_id}"
        raise HTTPException(503, "Core sign-in could not be verified.")

    Owner = Annotated[str, Depends(identity)]
    Generation = Annotated[int, Header(alias="X-Sync-Generation", ge=1)]
    base = "/api/v1/activities"

    @app.middleware("http")
    async def no_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(sqlite3.OperationalError)
    async def storage_unavailable(_, exc):
        return JSONResponse({"detail": "Activity storage is unavailable. Try again."}, status_code=503)

    @app.get(f"{base}/consent")
    def get_consent(owner: Owner):
        with db.transaction() as conn:
            return consent_row(conn, owner)

    @app.put(f"{base}/consent")
    async def put_consent(request: Request, owner: Owner):
        data = await decode(request, ConsentChange)

        def write():
            with db.transaction(write=True) as conn:
                current = consent_row(conn, owner)
                if current["enabled"] == data.enabled:
                    return current
                if data.generation != current["generation"]:
                    raise HTTPException(409, "Sync consent changed. Refresh before retrying.")
                generation = data.generation + 1
                conn.execute("INSERT INTO consent VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET generation=excluded.generation, enabled=excluded.enabled",
                             (owner, generation, int(data.enabled)))
                return {"enabled": data.enabled, "generation": generation}

        return await run_in_threadpool(write)

    @app.get(base)
    def list_activities(owner: Owner, after: UUID | None = None):
        with db.transaction() as conn:
            rows = conn.execute("SELECT * FROM activity WHERE owner=? AND id>? AND state!='uploading' ORDER BY id LIMIT 101",
                                (owner, str(after) if after else "")).fetchall()
            return {"items": [view(row) for row in rows[:100]], "next": rows[99]["id"] if len(rows) > 100 else None}

    @app.get(base + "/{activity_id}")
    def get_activity(owner: Owner, activity_id: UUID):
        with db.transaction() as conn:
            return view(activity_row(conn, owner, str(activity_id)))

    @app.put(base + "/{activity_id}/manifest")
    async def put_manifest(request: Request, owner: Owner, activity_id: UUID, generation: Generation):
        data = await decode(request, Manifest, 128 * 1024)
        metadata = json_data(data.metadata.model_dump())
        hashes = json_data(data.chunks)
        intent = sha(json_data([metadata, hashes]).encode())
        key = str(activity_id)

        def write():
            with db.transaction(write=True) as conn:
                check_consent(conn, owner, generation)
                prior = conn.execute("SELECT * FROM activity WHERE owner=? AND id=?", (owner, key)).fetchone()
                if prior:
                    if prior["state"] == "deleted" or prior["intent"] != intent:
                        raise HTTPException(409, "This activity ID is already used.")
                    return view(prior)
                check_quota(conn, owner)
                conn.execute("INSERT INTO activity VALUES(?,?,0,'uploading',?,?,?)", (owner, key, metadata, hashes, intent))
                return view(activity_row(conn, owner, key))

        return await run_in_threadpool(write)

    @app.put(base + "/{activity_id}/chunks/{ordinal}", status_code=204)
    async def put_chunk(request: Request, owner: Owner, activity_id: UUID, ordinal: int, generation: Generation):
        body = await capped_body(request, MAX_CHUNK_BYTES)
        checksum = sha(body)
        try:
            check_order(Points.validate_json(body))
        except ValidationError as exc:
            raise HTTPException(422, "Invalid track points.") from exc
        key = str(activity_id)

        def write():
            with db.transaction(write=True) as conn:
                check_consent(conn, owner, generation)
                row = activity_row(conn, owner, key)
                hashes = view(row)["chunks"]
                if not 0 <= ordinal < len(hashes) or hashes[ordinal] != checksum:
                    raise HTTPException(409, "Chunk does not match the upload manifest.")
                existing = conn.execute("SELECT digest FROM chunk WHERE owner=? AND id=? AND ordinal=?",
                                        (owner, key, ordinal)).fetchone()
                if existing and existing["digest"] == checksum:
                    return
                if row["state"] != "uploading" or existing:
                    raise HTTPException(409, "The track is no longer writable.")
                used = conn.execute("SELECT coalesce(sum(length(body)),0) FROM chunk WHERE owner=?", (owner,)).fetchone()[0]
                if used + len(body) > MAX_OWNER_TRACE_BYTES:
                    raise HTTPException(413, "Track storage quota reached.")
                conn.execute("INSERT INTO chunk VALUES(?,?,?,?,?)", (owner, key, ordinal, body, checksum))

        await run_in_threadpool(write)
        return Response(status_code=204)

    @app.post(base + "/{activity_id}/commit")
    def commit(owner: Owner, activity_id: UUID, generation: Generation):
        key = str(activity_id)
        with db.transaction(write=True) as conn:
            check_consent(conn, owner, generation)
            row = activity_row(conn, owner, key)
            if row["state"] == "ready":
                return view(row)
            if row["state"] != "uploading":
                raise HTTPException(409, "The activity was deleted.")
            hashes = view(row)["chunks"]
            actual = conn.execute("SELECT ordinal,digest FROM chunk WHERE owner=? AND id=? ORDER BY ordinal",
                                  (owner, key)).fetchall()
            if [(part["ordinal"], part["digest"]) for part in actual] != list(enumerate(hashes)):
                raise HTTPException(409, "Upload is incomplete.")
            previous = None
            for chunk in conn.execute("SELECT body FROM chunk WHERE owner=? AND id=? ORDER BY ordinal", (owner, key)):
                previous = check_order(Points.validate_json(chunk["body"]), previous)
            conn.execute("UPDATE activity SET state='ready',revision=1 WHERE owner=? AND id=?", (owner, key))
            return view(activity_row(conn, owner, key))

    @app.get(base + "/{activity_id}/chunks/{ordinal}")
    def get_chunk(owner: Owner, activity_id: UUID, ordinal: int):
        key = str(activity_id)
        with db.transaction() as conn:
            row = activity_row(conn, owner, key)
            if row["state"] != "ready":
                raise HTTPException(404, "Track not found.")
            part = conn.execute("SELECT body,digest FROM chunk WHERE owner=? AND id=? AND ordinal=?",
                                (owner, key, ordinal)).fetchone()
            if not part:
                raise HTTPException(404, "Chunk not found.")
            return Response(part["body"], media_type="application/json", headers={"X-Chunk-SHA256": part["digest"]})

    @app.patch(base + "/{activity_id}")
    async def edit(request: Request, owner: Owner, activity_id: UUID, generation: Generation):
        data = await decode(request, Edit)
        key = str(activity_id)

        def write():
            with db.transaction(write=True) as conn:
                check_consent(conn, owner, generation)
                row = activity_row(conn, owner, key)
                if row["state"] != "ready" or row["revision"] != data.revision:
                    raise HTTPException(409, "Activity changed. Fetch its current revision.")
                metadata = view(row)["metadata"]
                if metadata["title"] != data.title:
                    metadata["title"] = data.title
                    conn.execute("UPDATE activity SET metadata=?,revision=revision+1 WHERE owner=? AND id=?",
                                 (json_data(metadata), owner, key))
                return view(activity_row(conn, owner, key))

        return await run_in_threadpool(write)

    @app.delete(base + "/{activity_id}", status_code=204)
    def delete(owner: Owner, activity_id: UUID, revision: Annotated[int, Header(alias="X-Activity-Revision", ge=0)]):
        key = str(activity_id)
        with db.transaction(write=True) as conn:
            row = conn.execute("SELECT state,revision FROM activity WHERE owner=? AND id=?", (owner, key)).fetchone()
            if row is None:
                if revision != 0:
                    raise HTTPException(404, "Activity not found.")
                check_quota(conn, owner)
                conn.execute("INSERT INTO activity(owner,id,revision,state) VALUES(?,?,1,'deleted')", (owner, key))
                return Response(status_code=204)
            if row["state"] == "deleted":
                return Response(status_code=204)
            if row["revision"] != revision:
                raise HTTPException(409, "Activity changed. Fetch its current revision.")
            conn.execute("PRAGMA secure_delete=ON")
            conn.execute("DELETE FROM chunk WHERE owner=? AND id=?", (owner, key))
            conn.execute("""UPDATE activity SET state='deleted', revision=revision+1, metadata=NULL, manifest=NULL, intent=NULL
                          WHERE owner=? AND id=?""", (owner, key))
        return Response(status_code=204)

    install_route_air(app, Annotated[str, Depends(route_budget)], decode, Body, enabled=cams_enabled, **route_air_options)
    if social_db:
        community.install_community(app, social_db, Owner, decode, Body, frozenset(moderators))
    return app


def local_development_app():
    return create_app(os.environ["ACTIVITY_DATABASE_PATH"], cams_enabled=os.getenv("ACTIVITY_ENABLE_CAMS") == "1",
                      community_database=os.getenv("ACTIVITY_COMMUNITY_DATABASE_PATH") or None,
                      moderators=[owner.strip() for owner in os.getenv("ACTIVITY_COMMUNITY_MODERATORS", "").split(",") if re.fullmatch(r"[0-9a-f]{64}", owner.strip())])
