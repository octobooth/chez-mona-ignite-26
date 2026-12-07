import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("native runtime preserves the app but exposes no scanner, tickets, or receipt QR", async () => {
    const data = mkdtempSync(join(tmpdir(), "chez-mona-canvas-"));
    let worker;
    try {
        writeFileSync(join(data, "qr.json"), '{"enabled":true}');
        worker = await startLauncher({ data });
        const get = async (path) => fetch(new URL(path, worker.url));
        const original = JSON.parse(readFileSync(join(launcherPath, "content/labs.json"), "utf8"));
        for (const dish of original.dishes) delete dish.receipt.qr;
        let content = await (await get("/api/labs")).json();
        assert.deepEqual(content.dishes, original.dishes);
        assert.equal(content.station.canvas, true);
        assert.equal("qr_enabled" in content.station, false);
        const index = await (await get("/")).text();
        assert.equal(index, readFileSync(join(launcherPath, "static/index.html"), "utf8")
            .replace('  <script src="/vendor/jsQR.js"></script>\n', "")
            .replace('      <p class="muted">Pick a dish without scanning.</p>\n', ""));
        for (const file of ["app.css", "app.js", "mona-chef.svg", "fonts/OFL.txt"]) {
            assert.deepEqual(Buffer.from(await (await get(`/${file}`)).arrayBuffer()),
                readFileSync(join(launcherPath, "static", file)));
        }
        for (const path of ["/fridge.html", "/fridge.js", "/vendor/jsQR.js"]) {
            assert.equal((await get(path)).status, 404);
        }
        for (const path of ["/api/canvas/qr", "/api/ticket"]) {
            const response = await fetch(new URL(path, worker.url), {
                method: "POST", headers: { "Content-Type": "application/json" }, body: '{"enabled":true,"dish":"fusilli"}',
            });
            assert.equal(response.status, 404);
        }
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
        assert.equal("qr_enabled" in content.station, false);
        assert.ok(content.dishes.every((dish) => !("qr" in dish.receipt)));
    } finally {
        if (worker) await stop(worker);
        rmSync(data, { recursive: true, force: true });
    }
});
