import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export class Visits {
    constructor(store, kitchen, dir, catalog, station) {
        Object.assign(this, { store, kitchen, dir, catalog, station, busy: false });
    }
    current() {
        return this.store.get("visits", []).find((visit) => visit.state === "active") || null;
    }
    orders(visit) {
        return visit ? this.store.list().filter((row) => row.client?.startsWith(`${visit.id}-`)) : [];
    }
    require(id) {
        this.kitchen.guard();
        const visit = this.current();
        if (!visit || visit.id !== id) throw new Error("This visit has ended or changed. Return to the menu.");
        return visit;
    }
    create() {
        this.kitchen.guard();
        if (this.current()) return this.current();
        if (this.store.list().some((row) => row.state === "assigned")) throw new Error("Finish the earlier standalone order before starting a visit.");
        const settings = this.store.get("event");
        if (settings && Date.now() > Date.parse(settings.eventEnd)) throw new Error("This station's event has ended.");
        const id = randomUUID();
        const visit = {
            id, state: "active", workspace: join(this.dir, "visits", id), created: Date.now(),
            retainUntil: settings ? Date.parse(settings.eventEnd) + 7 * 86400_000 : Date.now() + 8 * 86400_000,
        };
        mkdirSync(visit.workspace, { recursive: true, mode: 0o700 });
        this.store.set("visits", [...this.store.get("visits", []), visit]);
        return visit;
    }
    async enter(input) {
        const visit = this.require(input.visit);
        const { item, selected } = this.kitchen.selection({ ...input, client: visit.id }, this.catalog.dishes);
        if (item.id === "fusilli") return null;
        const recipe = item.localRecipe || selected;
        const client = `${visit.id}-${recipe}`;
        const existing = this.orders(visit).find((row) => row.recipe === recipe);
        if (existing) {
            if (existing.state !== "assigned") throw new Error("This visit's dish needs the host's attention. Its recorded work will not be replaced or reused.");
            return existing;
        }
        if (this.busy) throw new Error("A dish is being attached. Wait for it to finish before opening another.");
        this.busy = true;
        try {
            const request = { ...input, recipe, client };
            if (this.catalog.recipes[recipe].local) {
                return await this.kitchen.createAndAssign(request, this.catalog.dishes, this.station, visit);
            }
            const settings = this.store.get("event");
            if (!settings?.account || !settings.owner || !settings.provisionerPath) throw new Error("This dish needs the station's GitHub account, target owner, and provisioner checkout configured. Your visit and other dishes are still available.");
            if (!settings.enabled || !settings.reserve[recipe]) throw new Error("This recipe needs an enabled, authorized station reserve. Your visit and other dishes are still available.");
            return await this.kitchen.assign(request, this.catalog.dishes);
        } finally { this.busy = false; }
    }
    finish(id) {
        const visit = this.require(id);
        const orders = this.orders(visit);
        if (this.busy || orders.some((row) => ["creating", "checking", "deleting"].includes(row.state))) {
            throw new Error("Wait for this visit's current operation before finishing.");
        }
        this.store.transaction(() => {
            for (const row of orders) if (!["retired", "deleted"].includes(row.state)) this.store.update(row.id, { state: "retired" });
            this.store.set("visits", this.store.get("visits").map((row) => row.id === id ? { ...row, state: "retired" } : row));
        });
        this.kitchen.replenish();
    }
}
