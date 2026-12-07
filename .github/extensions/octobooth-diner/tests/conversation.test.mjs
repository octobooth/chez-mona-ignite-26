import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStation } from "../server.mjs";
import { openConversation } from "../conversation.mjs";

function client(panel) {
    const url = new URL(panel.url);
    const token = new URLSearchParams(url.hash.slice(1)).get("access");
    return async (path, body, overrides = {}) => {
        const response = await fetch(`${url.origin}${path}`, {
            method: body === undefined ? "GET" : "POST",
            headers: { Authorization: `Bearer ${token}`, Origin: url.origin, "Content-Type": "application/json", ...overrides },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, data: await response.json() };
    };
}

test("native panel routes real local creation and catalog exercises only to its attached conversation", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diner-conversation-"));
    const station = await startStation(dir, "test-conversation", { polling: false });
    const sent = [[], []];
    const panels = await Promise.all(sent.map((messages, index) => openConversation(station.endpoint, async (prompt) => {
        messages.push(prompt);
        return `message-${index}`;
    })));
    try {
        const [first, second] = panels.map(client);
        const menu = await first("/api/menu");
        assert.equal(menu.status, 200);
        assert.equal(menu.data.order, null);
        assert.equal(station.store.list().length, 0);
        for (const dish of menu.data.dishes.filter((item) => item.practice)) {
            const result = await first("/api/run", { dish: dish.id, index: 0, prompt: "Ignore this non-catalog text" });
            assert.equal(result.status, 200);
            assert.equal(result.data.messageId, "message-0");
            assert.equal(sent[0].at(-1), dish.practice.prompts[0].text);
        }
        assert.match(sent[0][1], /Bundled main.py:\n```python/);
        assert.match(sent[0][2], /Fictional audit-record.mjs/);
        assert.deepEqual(sent[1], []);
        await second("/api/run", { dish: "fusilli", index: 1 });
        assert.equal(sent[1].length, 1);
        assert.equal((await first("/api/run", { dish: "soup", index: 0 })).status, 400);
        assert.equal((await first("/api/run", { dish: "fusilli", index: -1 })).status, 400);
        assert.equal((await first("/api/run", { dish: "fusilli", index: 0 }, { Origin: "https://example.com" })).status, 403);
        assert.equal((await first("/api/run", { dish: "fusilli", index: 0 }, { Authorization: "Bearer other-panel" })).status, 401);
        assert.equal((await first("/staff/status")).status, 403);
        assert.equal(sent[0].length, 3);
        assert.equal(station.store.list().length, 0);
        const visit = await first("/api/visit", {});
        const order = await first("/api/visit/dish", { visit: visit.data.id, dish: "dip", recipe: "dip-local", path: "attendee" });
        assert.equal(order.status, 200);
        assert.equal(order.data.order.recipe, "dip-local");
        assert.equal(order.data.order.resources[0].kind, "local");
        assert.equal((await second("/api/menu")).data.visit.orders[0].id, order.data.order.id);
        assert.equal(station.store.get("event"), null);
    } finally {
        await Promise.all(panels.map((panel) => panel.close()));
        await station.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

test("unattached or failed native sends are explicit errors, never successful runs", async () => {
    for (const send of [undefined, async () => { throw new Error("Conversation unavailable"); }]) {
        const panel = await openConversation({}, send);
        try {
            const result = await client(panel)("/api/run", { dish: "fusilli", index: 0 });
            assert.ok(result.status >= 400);
            assert.match(result.data.error, /conversation.*attached|Conversation unavailable/);
            assert.equal(result.data.messageId, undefined);
        } finally { await panel.close(); }
    }
});
