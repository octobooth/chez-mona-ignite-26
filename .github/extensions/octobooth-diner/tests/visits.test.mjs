import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStation } from "../server.mjs";

test("one visit lazily owns multiple dishes, preserves edits/restart, and never gives them to the next guest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diner-visits-"));
    let station = await startStation(dir, "test", { polling: false });
    const request = async (path, body, staff = false) => {
        const { origin, guestToken, staffToken } = station.endpoint;
        const response = await fetch(origin + path, {
            method: body === undefined ? "GET" : "POST",
            headers: { "Content-Type": "application/json", Origin: origin, Authorization: `Bearer ${staff ? staffToken : guestToken}` },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, data: await response.json() };
    };
    const enter = (visit, dish) => request("/api/visit/dish", { visit: visit.id, dish, path: "attendee" });
    try {
        assert.equal((await request("/api/menu")).data.visit, null);
        const config = { event: "test", station: "test", eventEnd: new Date(Date.now() + 86400_000).toISOString(),
            qrEnabled: false, maxResources: 4, reserve: {}, readinessMinutes: 10 };
        assert.equal((await request("/staff/configure", config, true)).status, 200);
        const saved = station.store.get("event");
        const first = (await request("/api/visit", {})).data;
        assert.ok(existsSync(first.workspace));
        assert.deepEqual(first.orders, []);
        assert.equal((await request("/api/visit", {})).data.id, first.id);
        assert.equal(station.store.list().length, 0);
        assert.equal((await enter(first, "fusilli")).status, 200);
        assert.equal(station.store.list().length, 0);
        assert.equal((await enter(first, "soup")).status, 400);
        const sdk = (await enter(first, "fried-chicken")).data.order;
        appendFileSync(join(sdk.resources[0].path, "main.py"), "\n# My attendee notes\n");
        assert.equal((await enter(first, "sandwich")).status, 400);
        const dip = (await enter(first, "dip")).data.order;
        assert.equal(sdk.resources[0].path, join(first.workspace, "sdk"));
        assert.equal(dip.resources[0].path, join(first.workspace, "dip-local"));
        assert.notEqual(sdk.id, dip.id);
        assert.equal((await enter(first, "fried-chicken")).data.order.id, sdk.id);
        assert.match(readFileSync(join(first.workspace, "sdk/main.py"), "utf8"), /My attendee notes/);
        assert.equal(station.store.list().length, 2);
        assert.deepEqual(station.store.get("event"), saved);
        assert.equal((await request("/staff/configure", config, true)).status, 400);
        await station.close();
        station = await startStation(dir, "test", { polling: false });
        const reopened = (await request("/api/menu")).data.visit;
        assert.equal(reopened.id, first.id);
        assert.equal(reopened.orders.length, 2);
        assert.equal((await enter(first, "fried-chicken")).data.order.id, sdk.id);
        assert.equal((await request("/api/visit/finish", { id: first.id })).status, 200);
        assert.ok(station.store.list().every((row) => row.state === "retired"));
        assert.equal((await request("/api/menu")).data.visit, null);
        const second = (await request("/api/visit", {})).data;
        assert.notEqual(second.id, first.id);
        assert.notEqual(second.workspace, first.workspace);
        assert.equal((await enter(first, "dip")).status, 400);
        const freshSdk = (await enter(second, "fried-chicken")).data.order;
        assert.notEqual(freshSdk.id, sdk.id);
        assert.doesNotMatch(readFileSync(join(freshSdk.resources[0].path, "main.py"), "utf8"), /My attendee notes/);
        assert.equal((await enter(second, "dip")).status, 200);
        await request("/api/visit/finish", { id: second.id });
        const capped = (await request("/api/visit", {})).data;
        assert.equal((await enter(capped, "fusilli")).status, 200);
        assert.match((await enter(capped, "dip")).data.error, /budget reached/);
        assert.ok(existsSync(join(first.workspace, "sdk/main.py")));
        await assert.rejects(station.kitchen.teardown(sdk.id, true), /Retention/);
        station.store.db.prepare("UPDATE environments SET retainUntil=0 WHERE id=?").run(sdk.id);
        await station.kitchen.teardown(sdk.id, true);
        assert.equal(existsSync(join(first.workspace, "sdk")), false);
        assert.ok(existsSync(join(first.workspace, "dip-local/audit-record.mjs")));
        assert.ok(existsSync(join(second.workspace, "sdk/main.py")));
    } finally {
        await station.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

test("a visit attaches prepared remote resources once, never provisions on dish entry, and finishes all resources", async () => {
    const dir = mkdtempSync(join(tmpdir(), "diner-visit-reserve-"));
    let release;
    let checks = 0;
    const station = await startStation(dir, "test", { polling: false, adapter: {
        create: async () => { throw new Error("Dish entry must not provision remote resources"); },
        ready: async (row) => {
            checks++;
            await new Promise((resolve) => { release = resolve; });
            return { ready: true, resources: row.resources };
        },
    } });
    try {
        const { Visits } = await import("../visits.mjs");
        const { catalog } = await import("../server.mjs");
        const visits = new Visits(station.store, station.kitchen, dir, catalog, "test");
        station.store.set("event", { event: "test", eventEnd: new Date(Date.now() + 86400_000).toISOString(),
            account: "test", owner: "test", provisionerPath: "/fixture", enabled: true, maxResources: 4, reserve: { delivery: 1 } });
        const visit = visits.create();
        await assert.rejects(visits.enter({ visit: visit.id, dish: "sandwich", path: "attendee" }), /cannot be served/);
        assert.equal(station.store.list().length, 0);
        const reserve = station.store.add("test", "delivery", Date.now() + 8 * 86400_000);
        station.store.update(reserve.id, { state: "ready", resources: [{ kind: "remote", repo: "fixture/prepared" }] });
        const attaching = visits.enter({ visit: visit.id, dish: "sandwich", path: "attendee" });
        assert.throws(() => visits.finish(visit.id), /current operation/);
        await assert.rejects(visits.enter({ visit: visit.id, dish: "sandwich", path: "attendee" }), /host's attention|being attached/);
        release();
        const attached = await attaching;
        assert.equal(attached.id, reserve.id);
        assert.equal((await visits.enter({ visit: visit.id, dish: "sandwich", path: "attendee" })).id, reserve.id);
        assert.equal(checks, 1);
        visits.finish(visit.id);
        assert.equal(station.store.find(reserve.id).state, "retired");
        assert.equal(visits.current(), null);
    } finally {
        await station.close();
        rmSync(dir, { recursive: true, force: true });
    }
});
