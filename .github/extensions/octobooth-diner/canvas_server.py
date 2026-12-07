"""Mount the original launcher, with isolated local data and an optional QR setting."""

import argparse
import json
import os
from pathlib import Path
import secrets
import signal
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--launcher", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--role", choices=("station", "fridge"), default="station")
    args = parser.parse_args()
    sys.path.insert(0, str(args.launcher))

    from chez_mona.config import StationConfig
    from chez_mona.sdk_session import SdkSessions
    from chez_mona.server import Handler, Launcher, LauncherServer

    settings = args.data / "qr.json"
    enabled = json.loads(settings.read_text())["enabled"] if settings.exists() else False
    if type(enabled) is not bool:
        raise ValueError("The station QR setting must be a boolean.")
    control = os.environ.pop("CHEZ_MONA_CANVAS_CONTROL")

    class CanvasConfig(StationConfig):
        qr_enabled = enabled

        def public(self):
            return {**super().public(), "canvas": True, "qr_enabled": self.qr_enabled}

    config = CanvasConfig(role=args.role)
    launcher = Launcher(config, sessions=SdkSessions(guests_dir=args.data / "guests"),
                        stats_path=args.data / "events.jsonl")

    class CanvasHandler(Handler):
        def do_POST(self):
            if self.path != "/api/canvas/qr":
                return super().do_POST()
            length = min(int(self.headers.get("Content-Length") or 0), 1024)
            raw = self.rfile.read(length)
            if (not self._host_ok()
                    or not secrets.compare_digest(self.headers.get("Authorization", ""), f"Bearer {control}")
                    or self.headers.get("Content-Type") != "application/json"):
                return self._json(403, {"error": "Forbidden"})
            try:
                body = json.loads(raw)
                if not isinstance(body, dict) or type(body.get("enabled")) is not bool:
                    raise ValueError("enabled must be a boolean")
                temporary = settings.with_suffix(".tmp")
                temporary.write_text(json.dumps({"enabled": body["enabled"]}))
                temporary.replace(settings)
                config.qr_enabled = body["enabled"]
                return self._json(200, {"enabled": config.qr_enabled})
            except (ValueError, OSError) as exc:
                return self._json(400, {"error": str(exc)})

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
