import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { launcherPath, startLauncher } from "../runtime.mjs";

async function stop(worker) {
    if (worker.child.exitCode !== null) return;
    const exited = once(worker.child, "exit");
    worker.child.kill("SIGTERM");
    await exited;
}

test("native runtime serves the original assets/catalog and scopes only QR and local data", async () => {
    const data = mkdtempSync(join(tmpdir(), "chez-mona-canvas-"));
    let worker;
    try {
        worker = await startLauncher({ data });
        const get = async (path) => fetch(new URL(path, worker.url));
        const original = JSON.parse(readFileSync(join(launcherPath, "content/labs.json"), "utf8"));
        let content = await (await get("/api/labs")).json();
        assert.deepEqual(content.dishes, original.dishes);
        assert.equal(content.station.canvas, true);
        assert.equal(content.station.qr_enabled, false);
        for (const file of ["index.html", "app.css", "app.js", "fridge.html", "fridge.js", "mona-chef.svg", "fonts/OFL.txt", "vendor/jsQR.LICENSE"]) {
            assert.deepEqual(Buffer.from(await (await get(`/${file}`)).arrayBuffer()),
                readFileSync(join(launcherPath, "static", file)));
        }
        const forbidden = await fetch(new URL("/api/canvas/qr", worker.url), {
            method: "POST", headers: { "Content-Type": "application/json" }, body: '{"enabled":true}',
        });
        assert.equal(forbidden.status, 403);
        await worker.setQr(true);
        assert.equal((await (await get("/api/labs")).json()).station.qr_enabled, true);
        for (const path of ["/api/session/start", "/api/complete", "/api/session/end"]) {
            const response = await fetch(new URL(path, worker.url), {
                method: "POST", headers: { "Content-Type": "application/json" }, body: '{"dish":"fusilli"}',
            });
            assert.equal(response.status, 200);
        }
        assert.match(readFileSync(join(data, "events.jsonl"), "utf8"), /fusilli/);
        await stop(worker);
        worker = await startLauncher({ data });
        content = await (await get("/api/labs")).json();
        assert.equal(content.station.qr_enabled, true, "QR preference survives launcher restart");
        await worker.setQr(false);
    } finally {
        if (worker) await stop(worker);
        rmSync(data, { recursive: true, force: true });
    }
});
