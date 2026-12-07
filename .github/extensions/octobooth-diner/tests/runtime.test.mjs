import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { launcherPath, startLauncher } from "../runtime.mjs";
import { openConversation } from "../conversation.mjs";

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

test("conversation boundary accepts only owning-canvas catalog chat prompts and confirms delivery", async () => {
    const data = mkdtempSync(join(tmpdir(), "chez-mona-send-"));
    let worker, panel, other;
    const sent = [];
    let accept;
    let sendingStarted;
    const started = new Promise((resolve) => { sendingStarted = resolve; });
    try {
        worker = await startLauncher({ data });
        panel = await openConversation(worker.url, async (prompt) => {
            sent.push(prompt);
            if (sent.length === 1) {
                sendingStarted();
                return new Promise((resolve) => { accept = resolve; });
            }
            throw new Error("Disconnected");
        });
        other = await openConversation(worker.url);
        const url = new URL(panel.url);
        const headers = {
            Origin: url.origin, "Content-Type": "application/json",
            Authorization: `Bearer ${new URLSearchParams(url.hash.slice(1)).get("copilot")}`,
        };
        const post = (body, overrides = {}) => fetch(new URL("/api/copilot", url), {
            method: "POST", headers: { ...headers, ...overrides }, body: JSON.stringify(body),
        });
        const content = await (await fetch(new URL("/api/labs", url))).json();
        assert.equal(content.station.canvas, true);
        assert.equal(content.dishes.length, 4);
        const selection = { dish: "fusilli", index: 4 };
        assert.equal((await post(selection, { Authorization: "" })).status, 401);
        assert.equal((await post(selection, { Origin: "https://example.com" })).status, 403);
        for (const body of [
            { dish: "fried-chicken", index: 4 }, { dish: "soup", index: 0 },
            { ...selection, prompt: "arbitrary text" }, { ...selection, sessionId: "another-session" },
        ]) assert.equal((await post(body)).status, 400);
        const pending = post(selection);
        await Promise.race([started, pending.then(() => { throw new Error("Send finished before acceptance"); })]);
        assert.equal((await post(selection)).status, 409);
        assert.deepEqual(sent, ["What is the difference between cascade and critique?"]);
        accept("accepted-message");
        const response = await pending;
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { messageId: "accepted-message" });
        const failure = await post({ dish: "fried-chicken", index: 2 });
        assert.equal(failure.status, 502);
        assert.match((await failure.json()).error, /Disconnected.*Check the conversation/);
        assert.deepEqual(sent, ["What is the difference between cascade and critique?", "What does define_tool do?"]);
        const otherUrl = new URL(other.url);
        assert.equal((await fetch(new URL("/api/copilot", otherUrl), {
            method: "POST", headers: { ...headers, Origin: otherUrl.origin }, body: JSON.stringify(selection),
        })).status, 401);
        const unattached = await fetch(new URL("/api/copilot", otherUrl), {
            method: "POST",
            headers: { ...headers, Origin: otherUrl.origin, Authorization: `Bearer ${new URLSearchParams(otherUrl.hash.slice(1)).get("copilot")}` },
            body: JSON.stringify(selection),
        });
        assert.equal(unattached.status, 503);
    } finally {
        if (accept) accept("cleanup");
        if (panel) await panel.close();
        if (other) await other.close();
        if (worker) await stop(worker);
        rmSync(data, { recursive: true, force: true });
    }
});
