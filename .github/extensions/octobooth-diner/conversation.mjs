import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { catalog } from "./server.mjs";
import { exercisePrompt, practiceDishes } from "./practice.mjs";

// Each native panel has its own guest capability and the conversation that opened it.
// The durable station worker never receives a session handle or operator credentials.
export async function openConversation(endpoint, sendPrompt) {
    const token = randomBytes(32).toString("hex");
    let origin;
    let sending = false;
    const json = (res, code, data) => {
        res.writeHead(code, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
    };
    const server = createServer(async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        try {
            if (req.headers.host !== new URL(origin).host) return json(res, 403, { error: "Unexpected host." });
            const path = new URL(req.url, origin).pathname;
            const authenticated = req.headers.authorization === `Bearer ${token}`;
            if (path.startsWith("/staff/")) return json(res, 403, { error: "Use the native staff action." });
            if (path.startsWith("/api/") && !authenticated) return json(res, 401, { error: "Reopen the diner from its native canvas." });
            if (!["GET", "POST"].includes(req.method)) return json(res, 405, { error: "Unsupported method." });
            let body = "";
            if (req.method === "POST") {
                if (!authenticated || req.headers.origin !== origin) return json(res, 403, { error: "Same-origin requests only." });
                if (req.headers["content-type"] !== "application/json") return json(res, 415, { error: "JSON required." });
                for await (const chunk of req) {
                    body += chunk;
                    if (body.length > 32_768) return json(res, 413, { error: "Request too large." });
                }
            }
            if (path === "/api/run" && req.method === "POST") {
                const input = JSON.parse(body);
                const prompt = exercisePrompt(catalog.dishes.find((dish) => dish.id === input.dish), input.index);
                if (!sendPrompt) return json(res, 503, { error: "No Copilot conversation is attached. Reopen the native diner canvas in your conversation." });
                if (sending) return json(res, 409, { error: "An exercise is already being sent." });
                sending = true;
                try {
                    const messageId = await sendPrompt(prompt);
                    return json(res, 200, { messageId });
                } finally { sending = false; }
            }
            const response = await fetch(`${endpoint.origin}${path}`, {
                method: req.method,
                headers: {
                    ...(authenticated ? { Authorization: `Bearer ${endpoint.guestToken}` } : {}),
                    ...(req.method === "POST" ? { Origin: endpoint.origin, "Content-Type": "application/json" } : {}),
                },
                body: req.method === "POST" ? body : undefined,
                redirect: "error",
            });
            if (path === "/api/menu" && response.ok) {
                const menu = await response.json();
                menu.dishes = practiceDishes(catalog.dishes);
                return json(res, 200, menu);
            }
            res.writeHead(response.status, Object.fromEntries([...response.headers].filter(([key]) =>
                ["content-type", "content-security-policy", "referrer-policy"].includes(key))));
            res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
            json(res, 400, { error: error.message });
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
    return {
        url: `${origin}/#access=${token}`,
        close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    };
}
