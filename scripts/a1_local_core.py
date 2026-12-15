"""Isolated, loopback-only Core for testing the Android recorder without STB/SMTP."""
import os
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient
import uvicorn

from app.main import create_app


def main():
    with TemporaryDirectory(prefix="aeriva-a1-core-") as directory:
        os.environ.update(
            DATABASE_PATH=str(Path(directory) / "qa.sqlite"),
            JWT_SECRET=secrets.token_hex(32),
            PARTNER_KEYS="{}",
            RESET_SMTP_HOST="",
        )
        app = create_app()
        accounts = [
            {"email": f"a1-{number}@example.org", "name": f"A1 Tester {number}", "password": secrets.token_urlsafe(15)}
            for number in (1, 2)
        ]
        with TestClient(app) as client:
            for account in accounts:
                if client.post("/api/v1/auth/register", json=account).status_code != 201:
                    raise RuntimeError("Akun QA lokal gagal dibuat.")

        print("Core lokal A1: http://127.0.0.1:18080. Akun sekali pakai, bukan akun STB:", flush=True)
        for account in accounts:
            print(f"  {account['email']}  {account['password']}", flush=True)
        uvicorn.run(app, host="127.0.0.1", port=18080, access_log=False)


if __name__ == "__main__":
    main()
