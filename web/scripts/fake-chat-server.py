"""Fake chat stream for free local tests of the chat panel (no Claude calls).

Run:  python3 -I web/scripts/fake-chat-server.py
Then start the dev server with REMINX_API_PROXY=http://127.0.0.1:8099
(preview config "web-fake-chat"). Only POST /v1/agent/chat answers; the
dashboard calls fail on purpose.
"""
import http.server
import json
import time

ANSWER = [
    "**Fake answer** for a local test.\n\n",
    "- Wise: 1,958.78 MXN\n",
    "- Western Union: 1,947.00 MXN\n\n",
    "| Option | They receive |\n|---|---|\n| Wise | 1,958.78 MXN |\n",
]


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        self.rfile.read(length)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()

        def send(kind, data):
            self.wfile.write(f"event: {kind}\ndata: {json.dumps(data)}\n\n".encode())
            self.wfile.flush()

        send("tool", {"name": "compare_routes", "status": "start"})
        time.sleep(1)
        send("tool", {"name": "compare_routes", "status": "done"})
        for part in ANSWER:
            self.wfile.write(b": ping\n\n")
            send("text", {"text": part})
            time.sleep(0.7)
        send("done", {"text": "".join(ANSWER), "stop_reason": "end_turn", "passes": 2, "tools": 1,
                      "cost_usd": 0, "seconds": 4.0, "model": "fake", "request_id": "fake"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", 8099), Handler).serve_forever()
