"""Local HTTP host for the decision engine.

All routing lives in ``decision_intelligence.api.handle_request`` so that this
server and the in-browser (Pyodide) build of the website run identical code.

    PYTHONPATH=src python -m decision_intelligence.bootstrap   # once
    PYTHONPATH=src python backend_api.py                       # http://127.0.0.1:8002
"""

from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import sys
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from decision_intelligence.api import handle_request  # noqa: E402
from decision_intelligence.database import DEFAULT_DATABASE_PATH  # noqa: E402

MAX_BODY_SIZE = 5 * 1024 * 1024
ALLOWED_ORIGIN = os.environ.get("SIMULATOR_ALLOWED_ORIGIN", "http://localhost:5173")


class DecisionSimulatorAPIHandler(BaseHTTPRequestHandler):
    def _send_json(self, data: object, status_code: int = 200) -> None:
        body = json.dumps(data, default=str).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", ALLOWED_ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send_json({}, 204)

    def _dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        body: dict = {}
        if method == "POST":
            # A browser lets any website send a plain-text POST here without asking first.
            if self.headers.get("Origin", ALLOWED_ORIGIN) != ALLOWED_ORIGIN:
                self._send_json({"error": "Origin not allowed"}, 403)
                return
            if self.headers.get_content_type() != "application/json":
                self._send_json({"error": "Content-Type must be application/json"}, 415)
                return
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY_SIZE:
                self._send_json({"error": "Request body exceeds 5MB limit"}, 413)
                return
            try:
                body = json.loads(self.rfile.read(length) or b"{}")
            except json.JSONDecodeError:
                self._send_json({"error": "Malformed JSON body"}, 400)
                return
        status, payload = handle_request(method, parsed.path, parse_qs(parsed.query), body)
        self._send_json(payload, status)

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


def run_server(host: str = "127.0.0.1", port: int = 8002) -> None:
    httpd = HTTPServer((host, port), DecisionSimulatorAPIHandler)
    print(f"[Simulator API] http://{host}:{port} (SQLite: {DEFAULT_DATABASE_PATH})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8002)
    args = parser.parse_args()
    run_server(args.host, args.port)
