"""PapiConnect Python backend.

Uses only the Python standard library so the deployment stays small and portable.
The server serves the Vite build and exposes the private request API.
"""
from __future__ import annotations

import html
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
STATIC_ROOT = ROOT / "dist" / "public"
PORT = int(os.environ.get("PORT", "3000"))
MAX_BODY_BYTES = 50 * 1024
RATE_WINDOW_SECONDS = 60 * 60
RATE_LIMIT = 3
CSRF_TOKEN = os.environ.get("PAPICONNECT_CSRF_TOKEN", "papiconnect-preview")

# Private in-process store for preview/dev. Replace with a database adapter before production.
submissions: list[dict[str, Any]] = []
rate_hits: dict[str, list[float]] = {}

ALLOWED_LOOKING_FOR = {"FWB", "Fuckmate", "Hookup", "One-night", "Casual Dating", "Other"}
ALLOWED_GENDERS = {"Man", "Woman", "Non-binary", "Prefer not to say"}
ALLOWED_PREFERRED = {"Men", "Women", "Any", "Non-binary", "No preference"}


def clean_text(value: Any, minimum: int = 0, maximum: int = 300) -> str:
    if not isinstance(value, str):
        raise ValueError("Expected text")
    value = html.escape(value.strip(), quote=True)
    if len(value) < minimum or len(value) > maximum:
        raise ValueError("Text length is outside the allowed range")
    return value


def validate_payload(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("Invalid request body")
    looking_for = payload.get("lookingFor")
    gender = payload.get("gender")
    preferred_gender = payload.get("preferredGender")
    if looking_for not in ALLOWED_LOOKING_FOR:
        raise ValueError("Invalid connection type")
    if gender not in ALLOWED_GENDERS:
        raise ValueError("Invalid gender")
    if preferred_gender not in ALLOWED_PREFERRED:
        raise ValueError("Invalid preferred gender")
    try:
        age = int(payload.get("age"))
    except (TypeError, ValueError) as exc:
        raise ValueError("Invalid age") from exc
    if age < 18 or age > 100:
        raise ValueError("Age must be between 18 and 100")
    return {
        "lookingFor": looking_for,
        "gender": clean_text(gender, 1, 40),
        "preferredGender": clean_text(preferred_gender, 1, 40),
        "age": age,
        "location": clean_text(payload.get("location", ""), 2, 80),
        "description": clean_text(payload.get("description", ""), 0, 300),
        "whatsapp": clean_text(payload.get("whatsapp", ""), 0, 30),
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def client_key(handler: BaseHTTPRequestHandler) -> str:
    # Use the socket peer by default; only trust a forwarded address when explicitly enabled.
    if os.environ.get("TRUST_PROXY_HEADERS") == "1":
        forwarded = handler.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return handler.client_address[0]


class PapiHandler(BaseHTTPRequestHandler):
    server_version = "PapiConnectPython/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep request logs minimal and never print submitted form data.
        super().log_message(format, *args)

    def send_json(self, status: int, body: dict[str, Any]) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        if self.path == "/api/health":
            self.send_json(200, {"status": "ok"})
            return
        if self.path == "/api/platform/config.js":
            self.serve_static(self.path)
            return
        if self.path.startswith("/api/"):
            self.send_json(404, {"error": "Not found"})
            return
        self.serve_static(self.path)

    def do_HEAD(self) -> None:
        if self.path == "/api/health":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            return
        self.send_response(200 if (STATIC_ROOT / "index.html").is_file() else 503)
        self.end_headers()

    def do_POST(self) -> None:
        if self.path != "/api/requests":
            self.send_json(404, {"error": "Not found"})
            return
        if self.headers.get("X-CSRF-Token") != CSRF_TOKEN:
            self.send_json(403, {"error": "Invalid CSRF token"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0
        if content_length <= 0 or content_length > MAX_BODY_BYTES:
            self.send_json(413, {"error": "Request body is too large"})
            return
        key = client_key(self)
        now = time.time()
        recent = [stamp for stamp in rate_hits.get(key, []) if now - stamp < RATE_WINDOW_SECONDS]
        if len(recent) >= RATE_LIMIT:
            rate_hits[key] = recent
            self.send_json(429, {"error": "Too many requests"})
            return
        try:
            payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
            record = validate_payload(payload)
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
            self.send_json(400, {"error": "Invalid request"})
            return
        rate_hits[key] = [*recent, now]
        submissions.append(record)
        if len(submissions) > 500:
            del submissions[:-500]
        self.send_json(201, {"ok": True})

    def serve_static(self, request_path: str) -> None:
        relative = unquote(request_path.split("?", 1)[0]).lstrip("/")
        if not relative or relative.endswith("/"):
            relative = f"{relative}index.html"
        candidate = (STATIC_ROOT / relative).resolve()
        try:
            candidate.relative_to(STATIC_ROOT.resolve())
        except ValueError:
            self.send_json(404, {"error": "Not found"})
            return
        if not candidate.is_file():
            candidate = STATIC_ROOT / "index.html"
        if not candidate.is_file():
            self.send_json(503, {"error": "Frontend build is not available"})
            return
        content = candidate.read_bytes()
        content_type = "text/html; charset=utf-8"
        if candidate.suffix == ".js":
            content_type = "text/javascript; charset=utf-8"
        elif candidate.suffix == ".css":
            content_type = "text/css; charset=utf-8"
        elif candidate.suffix == ".json":
            content_type = "application/json; charset=utf-8"
        elif candidate.suffix == ".png":
            content_type = "image/png"
        elif candidate.suffix == ".webp":
            content_type = "image/webp"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    if not STATIC_ROOT.exists():
        raise SystemExit("Frontend build missing. Run `pnpm build:static` first.")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), PapiHandler)
    print(f"PapiConnect Python backend listening on port {PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
