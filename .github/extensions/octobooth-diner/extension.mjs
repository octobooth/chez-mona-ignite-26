import { joinSession, createCanvas } from "@microsoft/copilot-sdk/extension";
import { homedir } from "node:os";
import { join } from "node:path";
import manifest from "./extension.json" with { type: "json" };
import { startLauncher } from "./runtime.mjs";

const workers = new Map();
const panels = new Map();
const [declaration] = manifest.canvases;
const session = await joinSession({
    canvases: { definitions: [createCanvas({
        ...declaration,
        actions: declaration.actions.map((action) => ({
            ...action,
            handler: async ({ instanceId, input }) => {
                const worker = panels.get(instanceId);
                if (!worker) throw new Error("Open the diner canvas first.");
                return worker.setQr(input.enabled);
            },
        })),
        open: async ({ instanceId, input }) => {
            const station = input?.station || "station";
            const role = input?.role || "station";
            const key = `${station}/${role}`;
            let pending = workers.get(key);
            if (!pending) {
                const data = join(process.env.COPILOT_HOME || join(homedir(), ".copilot"),
                    "octobooth-diner", "launcher", session.sessionId, station, role);
                pending = startLauncher({ data, role, python: input?.python }).then((worker) => {
                    worker.child.once("exit", () => {
                        if (workers.get(key) === pending) workers.delete(key);
                    });
                    return worker;
                }).catch((error) => {
                    if (workers.get(key) === pending) workers.delete(key);
                    throw error;
                });
                workers.set(key, pending);
            }
            const worker = await pending;
            panels.set(instanceId, worker);
            return { title: role === "fridge" ? "Chez Mona fridge" : "Chez Mona", url: worker.url };
        },
        onClose: ({ instanceId }) => { panels.delete(instanceId); },
    })] },
});

for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, async () => {
        await Promise.allSettled([...workers.values()].map(async (pending) => (await pending).child.kill("SIGTERM")));
        process.exit(0);
    });
}
