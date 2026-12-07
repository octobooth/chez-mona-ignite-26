import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launcherPath } from "./runtime.mjs";

const catalog = JSON.parse(readFileSync(join(launcherPath, "content/labs.json"), "utf8"));

export async function openConversation(endpoint, sendPrompt) {
    const token = randomBytes(32).toString("hex");
    let origin;
    let sending = false;
    const json = (res, status, value) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(value));
    };
    const server = createServer(async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        try {
            if (req.headers.host !== new URL(origin).host) return json(res, 403, { error: "Unexpected host." });
            if (!["GET", "POST"].includes(req.method)) return json(res, 405, { error: "Unsupported method." });
            const path = new URL(req.url, origin).pathname;
            let body = "";
            if (req.method === "POST") {
                if (req.headers.origin !== origin) return json(res, 403, { error: "Same-origin requests only." });
                if (req.headers["content-type"] !== "application/json") return json(res, 415, { error: "JSON required." });
                for await (const chunk of req) {
                    body += chunk;
                    if (body.length > 65_536) return json(res, 413, { error: "Request too large." });
                }
            }
            if (path === "/api/copilot" && req.method === "POST") {
                if (req.headers.authorization !== `Bearer ${token}`) {
                    return json(res, 401, { error: "Reopen the diner from its native Copilot canvas." });
                }
                const input = JSON.parse(body);
                if (!input || typeof input.dish !== "string" || !Number.isInteger(input.index) ||
                    Object.keys(input).some((key) => !["dish", "index"].includes(key))) {
                    return json(res, 400, { error: "Select a catalog chat prompt." });
                }
                const step = catalog.dishes.find((dish) => dish.id === input.dish)?.steps[input.index];
                if (step?.prompt_type !== "chat") return json(res, 400, { error: "Select a catalog chat prompt." });
                if (!sendPrompt) return json(res, 503, { error: "No Copilot conversation is attached. Reopen the native canvas." });
                if (sending) return json(res, 409, { error: "A prompt is already being sent. Wait for it to finish." });
                sending = true;
                try {
                    const messageId = await sendPrompt(step.prompt);
                    if (typeof messageId !== "string" || !messageId) throw new Error("Copilot did not confirm acceptance.");
                    return json(res, 200, { messageId });
                } finally { sending = false; }
            }
            const response = await fetch(new URL(path, endpoint), {
                method: req.method,
                headers: req.method === "POST" ? { "Content-Type": "application/json" } : {},
                body: req.method === "POST" ? body : undefined,
                redirect: "error",
            });
            const bytes = Buffer.from(await response.arrayBuffer());
            res.writeHead(response.status, { "Content-Type": response.headers.get("content-type") || "application/octet-stream" });
            res.end(bytes);
        } catch (error) {
            json(res, error instanceof SyntaxError ? 400 : 502, {
                error: `Could not confirm delivery: ${error.message} Check the conversation before trying again.`,
            });
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
    return {
        url: `${origin}/#copilot=${token}`,
        close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    };
}
