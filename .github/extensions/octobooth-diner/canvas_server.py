"""Mount the original cooking station with isolated local data and no QR flow."""

import argparse
import json
from pathlib import Path
import signal
import sys
from urllib.parse import urlparse


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--launcher", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    sys.path.insert(0, str(args.launcher))

    from chez_mona.config import StationConfig
    from chez_mona.sdk_session import SdkSessions
    from chez_mona.server import Handler, Launcher, LauncherServer, STATIC_DIR

    class CanvasConfig(StationConfig):
        def public(self):
            return {**super().public(), "canvas": True}

    config = CanvasConfig()
    launcher = Launcher(config, sessions=SdkSessions(guests_dir=args.data / "guests"),
                        stats_path=args.data / "events.jsonl")
    for dish in launcher.content["dishes"]:
        dish["receipt"].pop("qr")

    class CanvasHandler(Handler):
        def _static(self, path):
            target = (STATIC_DIR / path.lstrip("/")).resolve()
            if target.name in ("fridge.html", "fridge.js", "jsQR.js"):
                return self._json(404, {"error": "Not found"})
            if path in ("", "/") or target == STATIC_DIR / "index.html":
                page = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
                page = page.replace('  <script src="/vendor/jsQR.js"></script>\n', "")
                page = page.replace('      <p class="muted">Pick a dish without scanning.</p>\n', "")
                return self._send(200, page.encode("utf-8"), "text/html; charset=utf-8")
            return super()._static(path)

        def do_POST(self):
            if urlparse(self.path).path == "/api/ticket":
                self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 64 * 1024))
                return self._json(404, {"error": "Not found"})
            return super().do_POST()

    CanvasHandler.launcher = launcher
    server = LauncherServer(("127.0.0.1", 0), CanvasHandler)

    def stop(_signal, _frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    print(json.dumps({"url": f"http://127.0.0.1:{server.server_address[1]}/"}), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        launcher.sessions.end()
        server.server_close()


if __name__ == "__main__":
    main()
