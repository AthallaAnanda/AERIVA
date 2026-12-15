"""HTTP, identity and SQLite adapters. No business policy lives here."""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
from collections import defaultdict, deque
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic
from typing import Annotated

import jwt
from fastapi import FastAPI, Security
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader, HTTPBearer
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from pydantic import AwareDatetime, BaseModel, BeforeValidator, EmailStr, Field, StringConstraints
from starlette.exceptions import HTTPException

passwords = PasswordHash((Argon2Hasher(memory_cost=19456, time_cost=2, parallelism=1),))
dummy = passwords.hash("not-a-real-account")
hash_slots = BoundedSemaphore(2)
header = APIKeyHeader(name="X-API-Key", auto_error=False)
bearer = HTTPBearer(auto_error=False)
iso_date_time = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})")
CORE_ISSUER = "AERIVA Core API"


def recording_owner(account_id, generation):
    # Preserve the P2 SQLite owner namespace without returning a JWT generation after it is revoked.
    if generation is None:
        return secrets.token_hex(32)
    encoded = json.dumps([CORE_ISSUER, account_id, generation], separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def require_iso(value):
    if not isinstance(value, str) or iso_date_time.fullmatch(value) is None:
        raise ValueError("Gunakan ISO 8601 dengan zona waktu.")
    return value


ISODateTime = Annotated[AwareDatetime, BeforeValidator(require_iso)]


class Error(Exception):
    def __init__(self, status, code, message, headers=None):
        self.status, self.code, self.message, self.headers = status, code, message, headers


def window(start, end, max_days):
    if start.utcoffset() is not None and end.utcoffset() is not None:
        start, end = start.astimezone(UTC), end.astimezone(UTC)
        if timedelta(0) < end - start <= timedelta(days=max_days) and 2000 <= start.year <= end.year <= 2100:
            return start, end
    raise Error(400, "INVALID_REQUEST", f"Gunakan rentang berzona, maksimal {max_days} hari.")


def timestamp(value):
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


class Register(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    email: EmailStr
    password: Annotated[str, Field(min_length=12, max_length=128)]


class Login(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=1, max_length=128)]


class Database:
    def __init__(self, path):
        self.path = path

    @contextmanager
    def transaction(self, write=False):
        db = sqlite3.connect(self.path, timeout=4)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def initialize(self, schema=""):
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self.transaction() as db:
            db.executescript("""
                PRAGMA journal_mode = WAL;
                CREATE TABLE IF NOT EXISTS account (
                    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL, role TEXT NOT NULL, scope TEXT
                );
            """ + schema)
            db.execute("BEGIN IMMEDIATE")
            columns = {row["name"] for row in db.execute("PRAGMA table_info(account)")}
            if "session_key" not in columns:
                db.execute("ALTER TABLE account ADD COLUMN session_key TEXT")
            if "recording_id" not in columns:
                db.execute("ALTER TABLE account ADD COLUMN recording_id TEXT")
            pending = db.execute("SELECT id,session_key FROM account WHERE recording_id IS NULL").fetchall()
            db.executemany("UPDATE account SET recording_id=? WHERE id=?",
                           [(recording_owner(row["id"], row["session_key"]), row["id"]) for row in pending])
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS account_recording_id ON account(recording_id)")

    def create_account(self, data, role="user", scope=None, verify_registration=None):
        with hash_slots:
            digest = passwords.hash(data.password)
        email = data.email.lower()
        generation = secrets.token_hex(16)
        with self.transaction(write=True) as db:
            if verify_registration is not None:
                verify_registration(db, email)
            try:
                cursor = db.execute(
                    "INSERT INTO account(name,email,password_hash,role,scope,session_key) VALUES (?,?,?,?,?,?)",
                    (data.name, email, digest, role, scope, generation),
                )
                db.execute("UPDATE account SET recording_id=? WHERE id=?",
                           (recording_owner(cursor.lastrowid, generation), cursor.lastrowid))
            except sqlite3.IntegrityError as exc:
                raise Error(409, "ACCOUNT_EXISTS", "Email sudah terdaftar.") from exc
            return {"id": cursor.lastrowid, "name": data.name, "email": email}

    def backup(self, target):
        with self.transaction() as source:
            destination = sqlite3.connect(target)
            try:
                source.backup(destination)
            finally:
                destination.close()


def platform(title, db):
    secret = os.environ.get("JWT_SECRET", "")
    keys = json.loads(os.environ.get("PARTNER_KEYS") or "{}")
    if len(secret) < 32 or not isinstance(keys, dict) or any(
        not isinstance(v, str) or not v.isascii() or len(v) < 32 for v in keys.values()
    ) or len(set(keys.values())) != len(keys) or secret in keys.values():
        raise RuntimeError("Set JWT_SECRET dan PARTNER_KEYS dengan rahasia unik (minimal 32 karakter).")
    app = FastAPI(title=title, version="1.0.0", openapi_tags=[])
    calls = defaultdict(deque)
    lock = Lock()

    @app.middleware("http")
    async def no_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(Error)
    async def domain_error(_, exc):
        return JSONResponse({"error": {"code": exc.code, "message": exc.message}},
                            status_code=exc.status, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation(_, exc):
        fields = ", ".join(".".join(map(str, e["loc"])) for e in exc.errors())
        return await domain_error(None, Error(400, "INVALID_REQUEST", f"Periksa parameter: {fields}."))

    @app.exception_handler(HTTPException)
    async def http_error(_, exc):
        code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}.get(exc.status_code, "HTTP_ERROR")
        return await domain_error(None, Error(exc.status_code, code, str(exc.detail), exc.headers))

    @app.exception_handler(sqlite3.OperationalError)
    async def database_error(_, exc):
        return await domain_error(None, Error(503, "SOURCE_UNAVAILABLE", "Database sementara tidak tersedia."))

    def partner(key=Security(header)):
        name = next((name for name, value in keys.items()
                     if hmac.compare_digest(value.encode(), (key or "").encode())), None)
        if name is None:
            raise Error(401, "INVALID_API_KEY", "Kirim X-API-Key yang valid.")
        with lock:
            now = monotonic()
            history = calls[name]
            while history and history[0] <= now - 60:
                history.popleft()
            if len(history) >= 60:
                retry = max(1, int(60 - (now - history[0])) + 1)
                raise Error(429, "RATE_LIMITED", "Batas 60 permintaan per menit tercapai.",
                            {"Retry-After": str(retry)})
            history.append(now)
        return name

    def user(credentials=Security(bearer)):
        try:
            if credentials is None:
                raise jwt.InvalidTokenError()
            claims = jwt.decode(credentials.credentials, secret, algorithms=["HS256"],
                                issuer=title, options={"require": ["exp", "sub", "iss"]})
            with db.transaction() as conn:
                account = conn.execute("SELECT id,role,scope,session_key FROM account WHERE id=?", (claims["sub"],)).fetchone()
            if not account or account["session_key"] != claims.get("session_key"):
                raise jwt.InvalidTokenError()
            return dict(account)
        except jwt.InvalidTokenError as exc:
            raise Error(401, "INVALID_TOKEN", "Bearer token tidak valid.", {"WWW-Authenticate": "Bearer"}) from exc

    def login(data: Login):
        with db.transaction() as conn:
            row = conn.execute("SELECT id,password_hash,session_key FROM account WHERE email=?", (data.email.lower(),)).fetchone()
        with hash_slots:
            valid = passwords.verify(data.password, row["password_hash"] if row else dummy)
        if not valid or not row:
            raise Error(401, "INVALID_CREDENTIALS", "Email atau kata sandi salah.")
        token = jwt.encode({"sub": str(row["id"]), "iss": title, "session_key": row["session_key"],
                            "exp": datetime.now(UTC) + timedelta(hours=1)},
                           secret, algorithm="HS256")
        return {"access_token": token, "token_type": "bearer", "expires_in": 3600}

    def member_or_partner(key=Security(header), credentials=Security(bearer)):
        return user(credentials) if key is None and credentials else partner(key)

    return app, partner, user, login, member_or_partner
