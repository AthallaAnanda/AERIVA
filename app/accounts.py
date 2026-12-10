"""Authenticated account changes and opt-in SMTP password recovery."""
import hashlib
import hmac
import logging
import secrets
import smtplib
import ssl
from datetime import UTC, datetime
from email.message import EmailMessage
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import BackgroundTasks, Depends
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, EmailStr, Field, StringConstraints

from .platform import Error, Register, hash_slots, passwords

RESET_SCHEMA = """
    CREATE TABLE IF NOT EXISTS password_reset (
        account_id INTEGER PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE,
        digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, requested INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS signup_challenge (
        email TEXT PRIMARY KEY, digest TEXT NOT NULL, requested INTEGER NOT NULL,
        expires INTEGER NOT NULL, attempts INTEGER NOT NULL, ticket_digest TEXT, ticket_expires INTEGER
    );
"""


class NameChange(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ConfirmDeletion(BaseModel):
    password: Annotated[str, Field(min_length=1, max_length=128)]


class PasswordChange(BaseModel):
    current_password: Annotated[str, Field(min_length=1, max_length=128)]
    new_password: Annotated[str, Field(min_length=12, max_length=128)]


class ResetRequest(BaseModel):
    email: EmailStr


class ResetPassword(BaseModel):
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]
    password: Annotated[str, Field(min_length=12, max_length=128)]


class SignupCode(BaseModel):
    email: EmailStr
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class VerifiedRegister(Register):
    verification_token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


def smtp_mailer(settings):
    host, sender = settings.get("RESET_SMTP_HOST"), settings.get("RESET_FROM")
    if not host or not sender:
        return None

    def send(email, subject, body):
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = sender, email, subject
        message.set_content(body)
        with smtplib.SMTP_SSL(host, int(settings.get("RESET_SMTP_PORT") or "465"),
                              timeout=6, context=ssl.create_default_context()) as smtp:
            if settings.get("RESET_SMTP_USER"):
                smtp.login(settings["RESET_SMTP_USER"], settings.get("RESET_SMTP_PASSWORD", ""))
            smtp.send_message(message)

    return send


def smtp_sender(settings):
    mail = smtp_mailer(settings)
    origin = (settings.get("RESET_PUBLIC_ORIGIN") or "").rstrip("/")
    url = urlsplit(origin)
    if not (mail and url.scheme == "https" and url.hostname and not
            (url.username or url.password or url.path or url.query or url.fragment)):
        return None

    def send(email, token):
        mail(email, "Reset your AERIVA password",
             f"Open this link within 30 minutes to reset your AERIVA password:\n"
             f"{origin}/api/v1/auth/reset#{token}\n\nIf you didn't request this, ignore this email.")

    return send


def smtp_signup_sender(settings):
    mail = smtp_mailer(settings)
    if mail is None:
        return None

    def send(email, code):
        mail(email, "Verify your AERIVA email",
             f"Your AERIVA code is {code}. It expires in 10 minutes. If you didn't request it, ignore this email.")

    return send


def install_signup_routes(app, db, account_model, send, secret, clock):
    def now():
        return int(clock().timestamp())

    def digest(email, code):
        return hmac.new(secret.encode(), f"signup:v1\0{email}\0{code}".encode(), "sha256").hexdigest()

    def deliver(email):
        try:
            requested = now()
            with db.transaction(write=True) as conn:
                conn.execute("DELETE FROM signup_challenge WHERE requested <= ?", (requested - 86400,))
                if conn.execute("SELECT 1 FROM account WHERE email=?", (email,)).fetchone():
                    return
                code = f"{secrets.randbelow(1000000):06}"
                stored = conn.execute("""
                    INSERT INTO signup_challenge(email,digest,requested,expires,attempts) VALUES (?,?,?,?,0)
                    ON CONFLICT(email) DO UPDATE SET digest=excluded.digest, requested=excluded.requested,
                        expires=excluded.expires, attempts=0, ticket_digest=NULL, ticket_expires=NULL
                    WHERE signup_challenge.requested <= excluded.requested - 120
                """, (email, digest(email, code), requested, requested + 600)).rowcount
            if stored:
                send(email, code)
        except (OSError, ValueError):
            logging.getLogger(__name__).warning("Unable to send signup verification email")

    @app.post("/api/v1/auth/registration-code", tags=["Akun"], status_code=202)
    def send_code(data: ResetRequest, background: BackgroundTasks):
        if send is None:
            raise Error(503, "VERIFICATION_UNAVAILABLE", "Pengiriman kode belum tersedia.")
        background.add_task(deliver, data.email.lower())
        return {"status": "accepted"}

    @app.post("/api/v1/auth/registration-code/verify", tags=["Akun"])
    def verify_code(data: SignupCode):
        email = data.email.lower()
        verified_at = now()
        ticket = None
        with db.transaction(write=True) as conn:
            row = conn.execute("""
                SELECT digest FROM signup_challenge
                WHERE email=? AND expires>? AND attempts<5 AND ticket_digest IS NULL
            """, (email, verified_at)).fetchone()
            if row:
                if hmac.compare_digest(row["digest"], digest(email, data.code)):
                    ticket = secrets.token_urlsafe(32)
                    conn.execute("UPDATE signup_challenge SET digest='',ticket_digest=?,ticket_expires=? WHERE email=?",
                                 (hashlib.sha256(ticket.encode()).hexdigest(), verified_at + 900, email))
                else:
                    conn.execute("UPDATE signup_challenge SET attempts=attempts+1 WHERE email=?", (email,))
        if ticket is None:
            raise Error(400, "INVALID_VERIFICATION", "Kode tidak valid atau kedaluwarsa. Minta kode baru.")
        return {"verification_token": ticket, "expires_in": 900}

    @app.post("/api/v1/auth/register-verified", tags=["Akun"], status_code=201, response_model=account_model)
    def register_verified(data: VerifiedRegister):
        ticket_digest = hashlib.sha256(data.verification_token.encode()).hexdigest()

        def consume(conn, email):
            accepted = conn.execute("DELETE FROM signup_challenge WHERE email=? AND ticket_digest=? AND ticket_expires>?",
                                    (email, ticket_digest, now())).rowcount
            if not accepted:
                raise Error(400, "INVALID_VERIFICATION", "Verifikasi email tidak valid atau kedaluwarsa.")

        return db.create_account(data, verify_registration=consume)


def install_account_routes(app, db, user, account_model, send):
    def active_member(account):
        if account["role"] != "user":
            raise Error(403, "FORBIDDEN", "Fitur ini hanya untuk akun pengguna.")
        return account["id"]

    @app.patch("/api/v1/auth/me", tags=["Akun"], response_model=account_model)
    def rename(data: NameChange, account=Depends(user)):
        account_id = active_member(account)
        with db.transaction(write=True) as conn:
            row = conn.execute("UPDATE account SET name=? WHERE id=? AND session_key IS ? AND role='user' RETURNING id,name,email",
                               (data.name, account_id, account["session_key"])).fetchone()
        if not row:
            raise Error(401, "INVALID_TOKEN", "Bearer token tidak valid.")
        return dict(row)

    @app.delete("/api/v1/auth/me", tags=["Akun"], status_code=204)
    def delete(data: ConfirmDeletion, account=Depends(user)):
        account_id = active_member(account)
        with db.transaction() as conn:
            row = conn.execute("SELECT password_hash FROM account WHERE id=? AND session_key IS ?",
                               (account_id, account["session_key"])).fetchone()
        with hash_slots:
            valid = row and passwords.verify(data.password, row["password_hash"])
        if not valid:
            raise Error(403, "INVALID_CREDENTIALS", "Kata sandi salah.")
        with db.transaction(write=True) as conn:
            deleted = conn.execute("DELETE FROM account WHERE id=? AND session_key IS ? AND password_hash=? AND role='user'",
                                   (account_id, account["session_key"], row["password_hash"])).rowcount
        if not deleted:
            raise Error(409, "ACCOUNT_CHANGED", "Akun berubah. Silakan masuk kembali.")

    @app.post("/api/v1/auth/change-password", tags=["Akun"], status_code=204)
    def change_password(data: PasswordChange, account=Depends(user)):
        account_id = active_member(account)
        with db.transaction() as conn:
            row = conn.execute("SELECT password_hash FROM account WHERE id=? AND session_key IS ?",
                               (account_id, account["session_key"])).fetchone()
        with hash_slots:
            valid = row and passwords.verify(data.current_password, row["password_hash"])
        if not valid:
            raise Error(403, "INVALID_CREDENTIALS", "Kata sandi saat ini salah.")
        with hash_slots:
            updated_hash = passwords.hash(data.new_password)
        with db.transaction(write=True) as conn:
            updated = conn.execute(
                "UPDATE account SET password_hash=?, session_key=? WHERE id=? AND session_key IS ? AND password_hash=? AND role='user'",
                (updated_hash, secrets.token_hex(16), account_id, account["session_key"], row["password_hash"]),
            ).rowcount
            if updated:
                conn.execute("DELETE FROM password_reset WHERE account_id=?", (account_id,))
        if not updated:
            raise Error(409, "ACCOUNT_CHANGED", "Akun berubah. Silakan masuk kembali.")

    def send_recovery(email):
        try:
            now = int(datetime.now(UTC).timestamp())
            token = secrets.token_urlsafe(32)
            digest = hashlib.sha256(token.encode()).hexdigest()
            with db.transaction(write=True) as conn:
                account = conn.execute("SELECT id FROM account WHERE email=? AND role='user'", (email,)).fetchone()
                if not account:
                    return
                stored = conn.execute("""
                    INSERT INTO password_reset(account_id,digest,expires,requested) VALUES (?,?,?,?)
                    ON CONFLICT(account_id) DO UPDATE SET digest=excluded.digest, expires=excluded.expires,
                    requested=excluded.requested WHERE password_reset.requested <= excluded.requested - 120
                """, (account["id"], digest, now + 1800, now)).rowcount
            if stored:
                send(email, token)
        except (OSError, ValueError):
            logging.getLogger(__name__).warning("Unable to send password recovery email")

    @app.post("/api/v1/auth/password-reset", tags=["Akun"], status_code=202)
    def request_reset(data: ResetRequest, background: BackgroundTasks):
        if send is None:
            raise Error(503, "RESET_UNAVAILABLE", "Pengiriman tautan pemulihan belum tersedia.")
        background.add_task(send_recovery, data.email.lower())
        return {"status": "accepted"}

    @app.post("/api/v1/auth/password-reset/confirm", tags=["Akun"], status_code=204)
    def confirm_reset(data: ResetPassword):
        digest = hashlib.sha256(data.token.encode()).hexdigest()
        invalid = Error(400, "INVALID_RESET", "Tautan tidak valid atau sudah kedaluwarsa.")
        with db.transaction() as conn:
            exists = conn.execute("SELECT 1 FROM password_reset WHERE digest=? AND expires>?",
                                  (digest, int(datetime.now(UTC).timestamp()))).fetchone()
        if not exists:
            raise invalid
        with hash_slots:
            password_hash = passwords.hash(data.password)
        with db.transaction(write=True) as conn:
            row = conn.execute("DELETE FROM password_reset WHERE digest=? AND expires>? RETURNING account_id",
                               (digest, int(datetime.now(UTC).timestamp()))).fetchone()
            if not row:
                raise invalid
            conn.execute("UPDATE account SET password_hash=?,session_key=? WHERE id=?",
                         (password_hash, secrets.token_hex(16), row["account_id"]))

    @app.get("/api/v1/auth/reset", include_in_schema=False)
    def reset_page():
        return HTMLResponse(RESET_PAGE, headers={"Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"})


RESET_PAGE = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reset your AERIVA password</title>
<style>body{color-scheme:dark;background:#0b0b0c;color:#f5f5f7;font:16px system-ui;margin:0 auto;padding:24px;max-width:400px}label{display:block;margin:16px 0 6px}input,button{box-sizing:border-box;border:1px solid #787880;border-radius:12px;width:100%;padding:12px;font:inherit}button{margin-top:16px;color:#000;background:#f5f5f7;font-weight:600}</style>
<main><h1>Reset your password</h1><p id="status" role="status"></p>
<form id="reset" hidden>
<label for="password">New password (12–128 characters)</label>
<input id="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>
<label for="repeat">Confirm new password</label>
<input id="repeat" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>
<button id="submit">Save new password</button>
</form></main>
<script>
const token = location.hash.slice(1);
if (token) history.replaceState(null, '', location.pathname);
const status = document.getElementById('status'), form = document.getElementById('reset'),
  password = document.getElementById('password'), repeat = document.getElementById('repeat'), submit = document.getElementById('submit');
if (/^[A-Za-z0-9_-]{43}$/.test(token)) form.hidden = false;
else status.textContent = 'Open a new reset link from your email.';
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (password.value !== repeat.value) { status.textContent = 'Passwords do not match.'; repeat.focus(); return; }
  submit.disabled = true;
  try {
    const response = await fetch('/api/v1/auth/password-reset/confirm', {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token, password:password.value})});
    if (response.ok) { form.reset(); form.hidden = true; status.textContent = 'Password saved. Return to AERIVA and log in.'; }
    else status.textContent = response.status === 400 ? 'This link is invalid or has expired. Request a new one.' : 'Could not save your password. Try again.';
  } catch { status.textContent = 'Could not connect. Try again.'; }
  finally { submit.disabled = false; }
});
</script></html>"""
