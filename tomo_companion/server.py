"""Tomo server. Standard library only.

    python3 server.py

Then open http://127.0.0.1:8770/

Serves the web app from web/ and a JSON API under /api. Profiles and training
files are written to data/. The model API key is read from the environment or
a local .env file and is never sent to the browser.
"""

import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from tomo import content, views
from tomo.actions import Actions
from tomo.companion import Invalid
from tomo.providers import configured_provider
from tomo.store import NotFound, Store
from tomo.tasks import ModelError

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
MAX_BODY = 40_000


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


def _routes(actions):
    """(method, pattern, handler, returns_state). Handlers get (match, body)."""
    store = actions.store
    pid = r"/api/p/(?P<pid>[a-f0-9]{8})"

    def health(_match, _body):
        _provider, name, model = (None, "test", "test") if actions.provider_factory else configured_provider()
        return {"ok": True, "configured": name is not None, "provider": name, "model": model}

    def profiles(_match, _body):
        return {"profiles": [views.summary(store.load(item)) for item in store.ids()]}

    def delete_profile(match, _body):
        store.load(match["pid"])
        store.delete(match["pid"])
        return {}

    def by_profile(method):
        return lambda match, body: method(match["pid"], body)

    return [
        ("GET", r"/api/health", health, False),
        ("GET", r"/api/content", lambda _m, _b: {**content.public(), "meta": views.meta()}, False),
        ("GET", r"/api/profiles", profiles, False),
        ("POST", r"/api/profiles", lambda _m, body: actions.create_profile(body), False),
        ("GET", pid + r"/state", lambda _m, _b: {}, True),
        ("PATCH", pid, by_profile(actions.update_profile), True),
        ("DELETE", pid, delete_profile, False),
        ("POST", pid + r"/teach/start", by_profile(actions.teach_start), True),
        ("POST", pid + r"/teach/reply", by_profile(actions.teach_reply), True),
        ("POST", pid + r"/teach/draft", by_profile(actions.teach_draft), False),
        ("POST", pid + r"/teach/apply", by_profile(actions.teach_apply), True),
        ("POST", pid + r"/teach/evaluate", by_profile(actions.teach_evaluate), True),
        ("POST", pid + r"/lessons", by_profile(actions.add_lesson), True),
        ("PATCH", pid + r"/lessons/(?P<lid>L\d+)", lambda m, body: actions.edit_lesson(m["pid"], m["lid"], body), True),
        ("DELETE", pid + r"/lessons/(?P<lid>L\d+)", lambda m, _b: actions.remove_lesson(m["pid"], m["lid"]), True),
        ("POST", pid + r"/stories/finish", by_profile(actions.story_finish), True),
        ("POST", pid + r"/stories/observe", by_profile(actions.story_observe), True),
        ("POST", pid + r"/stories/keep", by_profile(actions.story_keep), True),
        ("POST", pid + r"/games/finish", by_profile(actions.game_finish), True),
        ("POST", pid + r"/world/step", by_profile(actions.world_step), True),
        ("POST", pid + r"/world/intervene", by_profile(actions.world_intervene), True),
        ("POST", pid + r"/world/retry", by_profile(actions.world_retry), True),
        ("POST", pid + r"/journal/write", by_profile(actions.journal_write), True),
        ("POST", pid + r"/journal/revisit", by_profile(actions.journal_revisit), True),
        ("POST", pid + r"/journal/recall", by_profile(actions.journal_recall), True),
        ("POST", pid + r"/bench/compare", by_profile(actions.bench_compare), False),
        ("POST", pid + r"/bench/dryrun", by_profile(actions.bench_dryrun), False),
    ]


class Handler(BaseHTTPRequestHandler):
    actions = None
    routes = ()

    def log_message(self, fmt, *args):
        # Request line only. Bodies and keys are never logged.
        super().log_message("%s", args[0] if args else fmt)

    def _send(self, status, payload, content_type="application/json; charset=utf-8", headers=None):
        data = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def _static(self, path):
        relative = "index.html" if path == "/" else path.lstrip("/")
        target = (WEB / relative).resolve()
        if WEB.resolve() not in target.parents or not target.is_file():
            self._send(404, {"error": "Not found."})
            return
        kind = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if kind.startswith("text/") or kind in ("application/javascript", "image/svg+xml"):
            kind += "; charset=utf-8"
        self._send(200, target.read_bytes(), kind)

    def _training_download(self, profile_id):
        store = self.actions.store
        try:
            store.load(profile_id)
        except NotFound:
            self._send(404, {"error": "Not found."})
            return
        self._send(
            200, store.training_text(profile_id).encode("utf-8"), "application/jsonl; charset=utf-8",
            {"Content-Disposition": f'attachment; filename="training-{profile_id}.jsonl"'},
        )

    def _body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length == 0:
            return {}
        if length > MAX_BODY:
            raise Invalid("That request is too large.", status=413)
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise Invalid("The request must be JSON.") from None
        if not isinstance(body, dict):
            raise Invalid("The request must be a JSON object.")
        return body

    def _dispatch(self, method):
        path = self.path.split("?", 1)[0]
        if not path.startswith("/api/"):
            if method == "GET":
                self._static(path)
            else:
                self._send(404, {"error": "Not found."})
            return
        download = re.fullmatch(r"/api/p/([a-f0-9]{8})/training\.jsonl", path)
        if method == "GET" and download:
            self._training_download(download.group(1))
            return
        for route_method, pattern, handler, returns_state in self.routes:
            if route_method != method:
                continue
            match = re.fullmatch(pattern, path)
            if not match:
                continue
            try:
                result = handler(match.groupdict(), self._body() if method != "GET" else {})
                if returns_state:
                    store = self.actions.store
                    result = {**result, "state": views.state(store.load(match["pid"]), store)}
            except NotFound:
                self._send(404, {"error": "That profile does not exist."})
            except (Invalid, ModelError) as error:
                self._send(error.status, {"error": str(error)})
            else:
                self._send(200, result)
            return
        self._send(404, {"error": "Not found."})

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PATCH(self):
        self._dispatch("PATCH")

    def do_DELETE(self):
        self._dispatch("DELETE")


def build_server(host="127.0.0.1", port=8770, data_dir=None, provider_factory=None):
    store = Store(data_dir or os.environ.get("TOMO_DATA_DIR") or ROOT / "data")
    actions = Actions(store, provider_factory)
    handler = type("TomoHandler", (Handler,), {"actions": actions, "routes": _routes(actions)})
    return ThreadingHTTPServer((host, port), handler)


def main():
    load_dotenv(ROOT / ".env")
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8770"))
    # Platforms like Render/Railway inject PORT; bind beyond localhost when HOST is set.
    server = build_server(host, port)
    _provider, name, model = configured_provider()
    print(f"Tomo is running at http://{host}:{port}/")
    print(f"Model: {name} / {model}" if name else "No model key found. Copy .env.example to .env and add one.")
    if host != "127.0.0.1":
        print("Listening beyond this computer. Anyone on the network can open the app and its profiles.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
