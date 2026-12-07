import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, closeSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { joinSession, createCanvas } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };
import { openConversation } from "./conversation.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const instances = new Map();
const panels = new Map();

async function connect(station) {
    if (!/^[a-z0-9][a-z0-9-]{0,38}$/.test(station)) throw new Error("Invalid station name.");
    const dir = join(process.env.COPILOT_HOME || join(homedir(), ".copilot"), "octobooth-diner", station);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    async function probe() {
        if (!existsSync(join(dir, "endpoint.json"))) return null;
        const endpoint = JSON.parse(readFileSync(join(dir, "endpoint.json"), "utf8"));
        try {
            const response = await fetch(`${endpoint.origin}/staff/status`, { headers: { Authorization: `Bearer ${endpoint.staffToken}` }, signal: AbortSignal.timeout(1000) });
            if (response.ok) return endpoint;
            throw new Error(`Station returned HTTP ${response.status}; inspect operator.log.`);
        } catch (error) {
            if (error.cause?.code === "ECONNREFUSED" || error.name === "TimeoutError") return null;
            throw error;
        }
    }
    const existing = await probe();
    if (existing) return existing;
    const log = openSync(join(dir, "worker.log"), "a", 0o600);
    // The host executable can be the bundled Copilot CLI, not a standalone Node binary.
    const child = spawn("node", [join(here, "server.mjs"), dir, station], {
        detached: true, stdio: ["ignore", log, log],
    });
    closeSync(log);
    let spawnError;
    child.on("error", (error) => { spawnError = error; });
    child.unref();
    for (let attempt = 0; attempt < 40; attempt++) {
        if (spawnError) throw spawnError;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const endpoint = await probe();
        if (endpoint) return endpoint;
    }
    throw new Error("Station worker did not start. Inspect worker.log; no provisioning was retried.");
}

async function staffAction(ctx, path, method = "POST") {
    const station = instances.get(ctx.instanceId);
    if (!station) throw new Error("Reopen the diner canvas before using a staff action.");
    const endpoint = await connect(station);
    const response = await fetch(`${endpoint.origin}/staff/${path}`, {
        method, headers: { Authorization: `Bearer ${endpoint.staffToken}`, "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify(ctx.input || {}) : undefined,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
}

const actionHandlers = {
    configure_event: (ctx) => staffAction(ctx, "configure"),
    set_qr_experience: (ctx) => staffAction(ctx, "qr"),
    set_kitchen_enabled: (ctx) => staffAction(ctx, "power"),
    operator_status: (ctx) => staffAction(ctx, "status", "GET"),
    retire_order: (ctx) => staffAction(ctx, "retire"),
    teardown_order: (ctx) => staffAction(ctx, "teardown"),
};
const [declaration] = manifest.canvases;
const session = await joinSession({
    canvases: { definitions: [createCanvas({
        ...declaration,
        actions: declaration.actions.map((action) => ({ ...action, handler: actionHandlers[action.name] })),
        open: async (ctx) => {
            const station = ctx.input?.station || instances.get(ctx.instanceId) || "preview";
            const endpoint = await connect(station);
            if (ctx.sessionId !== session.sessionId) throw new Error("Open the diner in its attached Copilot conversation.");
            await panels.get(ctx.instanceId)?.close();
            const panel = await openConversation(endpoint, (prompt) => session.send({ prompt }));
            panels.set(ctx.instanceId, panel);
            instances.set(ctx.instanceId, station);
            return { title: "Octobooth diner", url: panel.url };
        },
        // Closing a panel must not cancel preparation or release an assigned environment.
        onClose: async (ctx) => {
            await panels.get(ctx.instanceId)?.close();
            panels.delete(ctx.instanceId);
            instances.delete(ctx.instanceId);
        },
    })] },
});
