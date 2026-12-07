import { joinSession, createCanvas } from "@microsoft/copilot-sdk/extension";
import { homedir } from "node:os";
import { join } from "node:path";
import manifest from "./extension.json" with { type: "json" };
import { startLauncher } from "./runtime.mjs";

const workers = new Map();
const [declaration] = manifest.canvases;
const session = await joinSession({
    canvases: { definitions: [createCanvas({
        ...declaration,
        open: async ({ input }) => {
            const station = input?.station || "station";
            const key = station;
            let pending = workers.get(key);
            if (!pending) {
                const data = join(process.env.COPILOT_HOME || join(homedir(), ".copilot"),
                    "octobooth-diner", "launcher", session.sessionId, station, "station");
                pending = startLauncher({ data, python: input?.python }).then((worker) => {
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
            return { title: "Chez Mona", url: worker.url };
        },
    })] },
});

for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, async () => {
        await Promise.allSettled([...workers.values()].map(async (pending) => (await pending).child.kill("SIGTERM")));
        process.exit(0);
    });
}
