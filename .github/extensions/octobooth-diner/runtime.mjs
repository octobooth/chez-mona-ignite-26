import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = existsSync(join(here, "launcher", "chez_mona")) ? here : resolve(here, "../../..");
export const launcherPath = join(root, "launcher");

export async function startLauncher({ data, role = "station", python } = {}) {
    const venv = join(launcherPath, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const interpreter = python || process.env.CHEZ_MONA_PYTHON ||
        (existsSync(venv) ? venv : process.platform === "win32" ? "python" : "python3");
    mkdirSync(data, { recursive: true, mode: 0o700 });
    const token = randomBytes(32).toString("hex");
    const child = spawn(interpreter, ["-B", "-u", join(here, "canvas_server.py"),
        "--launcher", launcherPath, "--data", data, "--role", role], {
        cwd: launcherPath,
        env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", CHEZ_MONA_CANVAS_CONTROL: token },
        stdio: ["ignore", "pipe", "pipe"],
    });
    let diagnostics = "";
    child.stderr.on("data", (chunk) => { diagnostics = (diagnostics + chunk).slice(-6000); });
    const url = await new Promise((resolveUrl, reject) => {
        let output = "";
        const timer = setTimeout(() => {
            child.kill("SIGTERM");
            reject(new Error("The Chez Mona launcher did not start within 15 seconds."));
        }, 15000);
        const fail = (message) => {
            clearTimeout(timer);
            reject(new Error(`${message}\n${diagnostics}\nUse an existing Python 3.12+ environment with the launcher dependencies; set the canvas python input or CHEZ_MONA_PYTHON.`));
        };
        child.once("error", (error) => fail(error.message));
        child.once("exit", (code) => fail(`The Chez Mona launcher exited (${code}).`));
        child.stdout.on("data", (chunk) => {
            output += chunk;
            if (!output.includes("\n")) return;
            try {
                const ready = JSON.parse(output.split("\n")[0]);
                const address = new URL(ready.url);
                if (address.protocol !== "http:" || address.hostname !== "127.0.0.1") throw new Error("Invalid launcher address.");
                clearTimeout(timer);
                resolveUrl(address.href);
            } catch (error) {
                child.kill("SIGTERM");
                fail(error.message);
            }
        });
    });
    return {
        url, child,
        async setQr(enabled) {
            const response = await fetch(new URL("/api/canvas/qr", url), {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ enabled }),
                signal: AbortSignal.timeout(5000),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            return result;
        },
    };
}
