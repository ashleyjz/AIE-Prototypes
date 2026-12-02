"""Localhost server for the empathy prototype.

Serves the demo page and POST /api/learner. Lesson text is not written to disk.
The model API key is read from the environment or a local .env file.

    python3 server.py

Then open http://127.0.0.1:8765/
"""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from learner.providers import configured_provider
from learner.schema import DEFAULT_SCOPE, REQUIRED_CONSTRAINTS, LessonError
from learner.service import respond

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "index.html"
MAX_BODY = 20_000


def load_dotenv(path):
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


class LearnerHandler(BaseHTTPRequestHandler):
    provider_factory = None

    def log_message(self, fmt, *args):
        # Request line only. Body and keys are never logged.
        super().log_message("%s", args[0] if args else fmt)

    def _send(self, status, payload, content_type="application/json; charset=utf-8"):
        if isinstance(payload, str):
            data = payload.encode("utf-8")
        else:
            data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            if not INDEX.is_file():
                self._send(404, {"error": "index.html is missing."})
                return
            self._send(200, INDEX.read_text(encoding="utf-8"), "text/html; charset=utf-8")
            return
        if path == "/api/health":
            _provider, name, model = configured_provider()
            self._send(
                200,
                {
                    "ok": True,
                    "configured": name is not None,
                    "provider": name,
                    "model": model,
                    "defaultScope": DEFAULT_SCOPE,
                    "constraints": list(REQUIRED_CONSTRAINTS),
                },
            )
            return
        self._send(404, {"error": "Not found."})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/api/learner":
            self._send(404, {"error": "Not found."})
            return
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > MAX_BODY:
            self._send(400, {"error": "Lesson request is empty or too large."})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send(400, {"error": "Lesson request must be JSON."})
            return
        provider = self.provider_factory() if self.provider_factory else None
        try:
            result = respond(payload, provider=provider)
        except LessonError as error:
            self._send(error.status, {"error": str(error)})
            return
        self._send(200, result)


class _Factory:
    """A class-body function would become a method. Keep the factory unbound."""

    def __init__(self, factory):
        self.factory = factory

    def __call__(self):
        return self.factory()


def build_server(host="127.0.0.1", port=8765, provider_factory=None):
    handler = type(
        "BoundLearnerHandler",
        (LearnerHandler,),
        {"provider_factory": _Factory(provider_factory) if provider_factory else None},
    )
    return ThreadingHTTPServer((host, port), handler)


def main():
    load_dotenv(ROOT / ".env")
    host = "127.0.0.1"
    port = int(os.environ.get("PORT", "8765"))
    server = build_server(host, port)
    print(f"Teach Your AI is running at http://{host}:{port}/")
    print("Listening on localhost only. Lesson text is not saved.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
