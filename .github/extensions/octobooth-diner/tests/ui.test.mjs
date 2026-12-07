import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { catalog } from "../server.mjs";
import { exercisePrompt } from "../practice.mjs";

function renderer({ qrEnabled = false, media, startError, fetchHook } = {}) {
    const elements = new Map();
    const get = (id) => {
        if (!elements.has(id)) elements.set(id, {
            hidden: false, textContent: "", innerHTML: "", attributes: {}, handlers: {},
            addEventListener(name, callback) { this.handlers[name] = callback; },
            setAttribute(name, value) { this.attributes[name] = value; },
            querySelectorAll(selector) {
                return [...this.innerHTML.matchAll(/data-(dish|enter|run)="([^"]+)"/g)]
                    .filter((match) => selector === `[data-${match[1]}]`)
                    .map((match) => {
                        const button = get(`${id}-${match[1]}-${match[2]}`);
                        button.dataset = { [match[1]]: match[2] };
                        return button;
                    });
            }, scrollIntoView() {}, play: async () => {},
            focus() { this.focused = true; }, select() { this.selected = true; },
        });
        return elements.get(id);
    };
    const requests = [];
    let menu = { dishes: catalog.dishes.map((dish) => ({ ...dish, ...(dish.practice ? { practice: { ...dish.practice,
        prompts: dish.practice.prompts.map((prompt, index) => ({ ...prompt, text: exercisePrompt(dish, index) })),
    } } : {}) })), qrEnabled, client: "test", order: null, visit: null, event: "Test", environmentEnabled: false,
        sdkSource: readFileSync(new URL("../../../../copilot-sdk/main.py", import.meta.url), "utf8") };
    const context = vm.createContext({
        document: { getElementById: get, addEventListener() {}, hidden: false, createElement: () => ({ getContext: () => ({}) }) },
        window: { addEventListener() {} }, navigator: { mediaDevices: { getUserMedia: media || (() => { throw new Error("Unexpected camera request"); }) } },
        URL, URLSearchParams, location: { hash: "" }, history: { replaceState() {} },
        sessionStorage: { getItem() { return "test"; }, setItem() {} },
        setInterval() {}, setTimeout() {}, requestAnimationFrame() {},
        fetch: async (path, options) => {
            requests.push({ path, options });
            const overridden = fetchHook?.(path, options, structuredClone(menu));
            if (overridden) return overridden;
            if (startError && path === "/api/visit/dish") return { ok: false, json: async () => ({ error: startError }) };
            if (path === "/api/visit") menu.visit ||= { id: "visit", workspace: "/visit", orders: [] };
            if (path === "/api/visit/finish") menu.visit = null;
            let order;
            if (path === "/api/visit/dish") {
                const input = JSON.parse(options.body);
                order = { id: input.recipe, recipe: input.recipe, path: input.path, resources: [] };
                menu.visit.orders.push(order);
            }
            return { ok: true, json: async () => structuredClone(path === "/api/menu" ? menu :
                path === "/api/visit" ? menu.visit : { visit: menu.visit, order }) };
        },
    });
    vm.runInContext(readFileSync(new URL("../ui.js", import.meta.url), "utf8"), context);
    return { context, get, requests, html: () => [...elements.values()].map((item) => item.innerHTML).join(""),
        setMenu: (value) => { menu = { ...menu, ...value }; }, eval: (code) => vm.runInContext(code, context) };
}

test("QR-disabled mode never requests a camera and opens the guide without allocation", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    await ui.eval("startCamera()");
    assert.equal(ui.get("scan").hidden, true);
    ui.eval("openDish('fried-chicken')");
    assert.equal(ui.requests.filter((r) => r.path.startsWith("/api/create")).length, 0);
    assert.match(ui.get("order").innerHTML, /LAB GUIDE/);
    assert.match(ui.get("order").innerHTML, /No environment is attached/);
    assert.match(ui.get("order").innerHTML, /define_tool/);
    assert.match(ui.get("order").innerHTML, /Try it in Copilot/);
    assert.doesNotMatch(ui.get("order").innerHTML, /Open in VS Code|Create a local starter/);
    assert.doesNotMatch(ui.get("order").innerHTML, /id="use-environment"/);
    assert.equal(ui.get("create-visit").hidden, true);
    assert.equal(ui.get("visit").hidden, true);
});

test("one main-menu create starts a visit; dishes attach lazily and revisits do not allocate again", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    assert.equal(ui.get("create-visit").hidden, false);
    assert.equal(ui.get("visit-intro").hidden, false);
    assert.equal(ui.requests.filter((item) => item.options.method === "POST").length, 0);
    await ui.get("create-visit").handlers.click();
    assert.equal(ui.eval("state.selection"), null);
    assert.equal(ui.eval("state.visit.orders.length"), 0);
    assert.equal(ui.get("create-visit").hidden, true);
    assert.equal(ui.get("visit-intro").hidden, true);
    assert.equal(ui.get("visit").hidden, false);
    assert.equal(ui.get("finish-visit").hidden, false);
    assert.doesNotMatch(ui.html(), /Your visit workspace|\/visit|Your work stays/);
    assert.equal(ui.get("menu").querySelectorAll("[data-enter]").length, 5);
    await ui.get("menu-enter-dip").handlers.click();
    assert.equal(ui.eval("state.selection.dish"), "dip");
    assert.equal(ui.eval("state.visit.orders[0].recipe"), "dip-local");
    assert.match(ui.get("order").innerHTML, /Local remediation exercise/);
    assert.doesNotMatch(ui.html(), /Switch dishes freely|your work stays|Finish visit retires/);
    ui.get("back-menu").handlers.click();
    await ui.get("menu-enter-fusilli").handlers.click();
    ui.get("back-menu").handlers.click();
    await ui.get("menu-enter-fried-chicken").handlers.click();
    ui.get("back-menu").handlers.click();
    await ui.get("menu-enter-dip").handlers.click();
    assert.equal(ui.eval("state.visit.orders.length"), 2);
    assert.deepEqual(ui.requests.filter((item) => item.options.method === "POST").map((item) => item.path),
        ["/api/visit", "/api/visit/dish", "/api/visit/dish"]);
    await ui.get("finish-visit").handlers.click();
    assert.equal(ui.eval("state.visit"), null);
    assert.equal(ui.eval("state.selection"), null);
});

test("active guides retain actionable lab folders without a visit-root banner", async () => {
    const ui = renderer();
    ui.setMenu({ visit: { id: "private-visit-id", workspace: "/private/visit-root", orders: [
        { recipe: "sdk", resources: [{ kind: "local", path: "/owned/sdk-starter" }] },
    ] } });
    await ui.eval("refresh()");
    await ui.get("menu-enter-fried-chicken").handlers.click();
    assert.match(ui.get("order").innerHTML, /Your own starter folder: <code>\/owned\/sdk-starter<\/code>/);
    assert.doesNotMatch(ui.html(), /private-visit-id|\/private\/visit-root|Your visit workspace|your work stays|Your work stays/);
    assert.equal(ui.get("finish-visit").hidden, false);
});

test("menu creation uses the chosen staff variation; reading its guide does not create", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    await ui.get("create-visit").handlers.click();
    ui.get("staff").handlers.click();
    ui.get("recipe-sandwich").value = "delivery-stack";
    await ui.get("menu-dish-sandwich").handlers.click();
    assert.equal(ui.requests.filter((item) => item.path === "/api/visit/dish").length, 0);
    ui.get("back-menu").handlers.click();
    ui.get("recipe-sandwich").value = "delivery-stack";
    await ui.get("menu-enter-sandwich").handlers.click();
    const request = JSON.parse(ui.requests.find((item) => item.path === "/api/visit/dish").options.body);
    assert.equal(request.recipe, "delivery-stack");
    assert.equal(request.path, "staff");
});

test("late menu polling cannot erase a started visit or resurrect a finished visit", async () => {
    let release;
    let delayMenu = false;
    const ui = renderer({ fetchHook: (path, options, menu) => {
        if (path === "/api/menu" && delayMenu) {
            delayMenu = false;
            return new Promise((resolve) => { release = () => resolve({ ok: true, json: async () => menu }); });
        }
    } });
    await ui.eval("refresh()");
    delayMenu = true;
    const beforeStart = ui.eval("refresh()");
    await ui.get("create-visit").handlers.click();
    release();
    await beforeStart;
    assert.equal(ui.eval("state.visit.id"), "visit");

    delayMenu = true;
    const beforeFinish = ui.eval("refresh()");
    await ui.get("finish-visit").handlers.click();
    release();
    await beforeFinish;
    assert.equal(ui.eval("state.visit"), null);
    assert.equal(ui.eval("state.selection"), null);
});

test("one unavailable dish keeps the visit and other guides usable", async () => {
    const ui = renderer();
    ui.setMenu({ environmentEnabled: true });
    await ui.eval("refresh()");
    await ui.get("create-visit").handlers.click();
    await ui.eval("enterDish('fried-chicken')");
    const starts = ui.requests.filter((r) => r.path === "/api/visit/dish");
    assert.equal(starts.length, 1);
    assert.equal(JSON.parse(starts[0].options.body).dish, "fried-chicken");
    assert.match(ui.get("order").innerHTML, /YOUR ORDER/);
    const blocked = renderer({ startError: "No prepared environment" });
    await blocked.eval("refresh()");
    await blocked.get("create-visit").handlers.click();
    await blocked.eval("enterDish('soup')");
    assert.equal(blocked.get("notice").textContent, "No prepared environment");
    assert.match(blocked.get("order").innerHTML, /LAB GUIDE/);
    assert.equal(blocked.eval("state.visit.id"), "visit");
    blocked.get("back-menu").handlers.click();
    await blocked.get("menu-enter-fusilli").handlers.click();
    assert.equal(blocked.eval("state.selection.dish"), "fusilli");
    assert.equal(blocked.get("notice").textContent, "");
});

test("all five guides and staff variations remain browsable while paused and survive polling", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    for (const path of ["attendee", "staff"]) {
        ui.eval(`state.path = '${path}'`);
        for (const dish of catalog.dishes) {
            ui.eval(`openDish('${dish.id}')`);
            assert.match(ui.get("order").innerHTML, /LAB GUIDE/);
            assert.ok(ui.get("order").innerHTML.includes(dish.name));
            const markup = ui.get("order").innerHTML;
            await ui.eval("refresh()");
            assert.equal(ui.get("order").innerHTML, markup);
            if (path === "staff") {
                for (const variant of dish.variants) {
                    ui.get(`recipe-${dish.id}`).value = variant.recipe;
                    ui.eval(`openDish('${dish.id}')`);
                    assert.equal(ui.eval("state.selection.recipe"), variant.recipe);
                    assert.ok(ui.get("order").innerHTML.includes(variant.label.replaceAll("&", "&amp;")));
                }
            }
        }
    }
    assert.equal(ui.requests.filter((r) => r.options?.method === "POST").length, 0);
});

test("browsing another guide does not discard an active local order", async () => {
    const ui = renderer();
    ui.setMenu({ environmentEnabled: true });
    await ui.eval("refresh()");
    await ui.get("create-visit").handlers.click();
    await ui.eval("enterDish('fried-chicken')");
    assert.equal(ui.requests.filter((r) => r.path === "/api/visit/dish").length, 1);
    ui.eval("openDish('fusilli')");
    assert.equal(ui.eval("state.visit.orders[0].id"), "sdk");
    await ui.eval("enterDish('fried-chicken')");
    assert.match(ui.get("order").innerHTML, /YOUR ORDER/);
});

test("Run in Copilot dispatches the catalog identifier once and reports a missing conversation", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    ui.eval("openDish('fried-chicken')");
    assert.match(ui.get("order").innerHTML, /Bundled main.py:/);
    assert.match(ui.get("order").innerHTML, /class GetMenuParams/);
    ui.get("prompt-0").value = "Not an allowed catalog exercise";
    const button = ui.get("order-run-0");
    await Promise.all([button.handlers.click(), button.handlers.click()]);
    assert.match(ui.get("run-status").textContent, /Sent to this Copilot conversation/);
    const requests = ui.requests.filter((r) => r.options?.method === "POST");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, "/api/run");
    assert.deepEqual(JSON.parse(requests[0].options.body), { dish: "fried-chicken", index: 0 });
    assert.equal(button.disabled, false);

    const blocked = renderer({ fetchHook: (path) => path === "/api/run" ? {
        ok: false, json: async () => ({ error: "No Copilot conversation is attached." }),
    } : undefined });
    await blocked.eval("refresh()");
    blocked.eval("openDish('fusilli')");
    await blocked.get("order-run-0").handlers.click();
    assert.equal(blocked.get("run-status").textContent, "No Copilot conversation is attached.");
    assert.equal(blocked.get("order-run-0").disabled, false);
    assert.doesNotMatch(blocked.get("order").innerHTML, /Copy prompt|data-copy|paste it/);
});

test("existing QR payload normalization supports all five dishes without URL execution", async () => {
    const ui = renderer({ qrEnabled: true });
    await ui.eval("refresh()");
    assert.equal(ui.get("scan").hidden, false);
    assert.equal(ui.eval("decodeTicket(' Fried_Chicken ')"), "fried-chicken");
    assert.equal(ui.eval("decodeTicket('sandwich')"), "sandwich");
    assert.equal(ui.eval("decodeTicket('https://example.com/fusilli')"), null);
    assert.equal(ui.eval("decodeTicket('unknown')"), null);
});

test("returning to the menu permits ticket scanning without releasing an active order", async () => {
    let requested = 0;
    let stopped = 0;
    const ui = renderer({ qrEnabled: true, media: async () => {
        requested++;
        return { getTracks: () => [{ stop: () => stopped++ }] };
    } });
    ui.setMenu({ visit: { id: "visit", workspace: "/visit", orders: [{ id: "owned", recipe: "sdk", path: "attendee", resources: [] }] } });
    await ui.eval("refresh()");
    ui.eval("openDish('fried-chicken')");
    await ui.eval("startCamera()");
    assert.equal(requested, 0);
    ui.get("back-menu").handlers.click();
    assert.equal(ui.get("scan").hidden, false);
    await ui.eval("startCamera()");
    assert.equal(requested, 1);
    assert.equal(ui.eval("state.visit.orders[0].id"), "owned");
    ui.eval("openDish('fusilli')");
    assert.equal(stopped, 1);
    assert.equal(ui.eval("state.visit.orders[0].id"), "owned");
    assert.equal(ui.requests.filter((r) => r.options?.method === "POST").length, 0);
});

test("disabling QR while camera permission is pending stops the returned stream", async () => {
    let resolveMedia;
    let stopped = 0;
    const ui = renderer({ qrEnabled: true, media: () => new Promise((resolve) => { resolveMedia = resolve; }) });
    await ui.eval("refresh()");
    const pending = ui.eval("startCamera()");
    ui.eval("setQr(false)");
    resolveMedia({ getTracks: () => [{ stop: () => stopped++ }] });
    await pending;
    assert.equal(stopped, 1);
    assert.equal(ui.get("scan").hidden, true);
});

test("a decoded ticket opens the identical guide as direct selection without assigning an environment", async () => {
    let stopped = 0;
    const ui = renderer({ qrEnabled: true, media: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) });
    await ui.eval("refresh()");
    ui.eval("openDish('soup')");
    const direct = ui.get("order").innerHTML;
    ui.get("back-menu").handlers.click();
    Object.assign(ui.get("video"), { readyState: 2, videoWidth: 100, videoHeight: 100 });
    ui.context.document.createElement = () => ({ getContext: () => ({
        drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    }) });
    ui.context.jsQR = () => ({ data: "soup" });
    await ui.eval("startCamera()");
    assert.equal(ui.get("order").innerHTML, direct);
    assert.equal(stopped, 1);
    assert.equal(ui.requests.filter((r) => r.options?.method === "POST").length, 0);
});
