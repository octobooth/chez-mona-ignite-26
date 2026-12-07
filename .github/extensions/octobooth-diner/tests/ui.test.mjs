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
                return [...this.innerHTML.matchAll(/data-(dish|create|run)="([^"]+)"/g)]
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
    } } : {}) })), qrEnabled, client: "test", order: null, event: "Test", environmentEnabled: false,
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
            if (startError && path.startsWith("/api/create")) return { ok: false, json: async () => ({ error: startError }) };
            return { ok: true, json: async () => path === "/api/menu" ? menu : {
                id: "order", recipe: "sdk", path: "attendee", resources: [],
            } };
        },
    });
    vm.runInContext(readFileSync(new URL("../ui.js", import.meta.url), "utf8"), context);
    return { context, get, requests, setMenu: (value) => { menu = { ...menu, ...value }; }, eval: (code) => vm.runInContext(code, context) };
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
    assert.match(ui.get("order").innerHTML, /id="use-environment">Create environment/);
});

test("main-menu Create environment attaches the exercise in one selection and resumes without another POST", async () => {
    const ui = renderer({ fetchHook: (path) => path === "/api/create" ? {
        ok: true, json: async () => ({ id: "local", recipe: "dip-local", path: "attendee", resources: [{ kind: "local", path: "/test/exercise" }] }),
    } : undefined });
    await ui.eval("refresh()");
    assert.equal(ui.get("menu").querySelectorAll("[data-create]").length, 5);
    assert.equal(ui.requests.filter((item) => item.options.method === "POST").length, 0);
    await ui.get("menu-create-dip").handlers.click();
    assert.equal(ui.eval("state.selection.dish"), "dip");
    assert.equal(ui.eval("state.order.id"), "local");
    assert.match(ui.get("order").innerHTML, /\/test\/exercise/);
    assert.match(ui.get("order").innerHTML, /Local remediation exercise/);
    ui.get("back-menu").handlers.click();
    assert.match(ui.get("menu").innerHTML, /Resume environment/);
    await ui.get("menu-create-dip").handlers.click();
    assert.equal(ui.eval("state.order.id"), "local");
    assert.deepEqual(ui.requests.filter((item) => item.options.method === "POST").map((item) => item.path), ["/api/create"]);
});

test("menu creation uses the chosen staff variation; reading its guide does not create", async () => {
    const ui = renderer();
    await ui.eval("refresh()");
    ui.get("staff").handlers.click();
    ui.get("recipe-sandwich").value = "delivery-stack";
    await ui.get("menu-dish-sandwich").handlers.click();
    assert.equal(ui.requests.filter((item) => item.options.method === "POST").length, 0);
    ui.get("back-menu").handlers.click();
    ui.get("recipe-sandwich").value = "delivery-stack";
    await ui.get("menu-create-sandwich").handlers.click();
    const request = JSON.parse(ui.requests.find((item) => item.path === "/api/create").options.body);
    assert.equal(request.recipe, "delivery-stack");
    assert.equal(request.path, "staff");
});

test("late menu polling cannot erase a started order or resurrect a finished order", async () => {
    let release;
    let delayMenu = false;
    const ui = renderer({ fetchHook: (path, options, menu) => {
        if (path === "/api/menu" && delayMenu) {
            delayMenu = false;
            return new Promise((resolve) => { release = () => resolve({ ok: true, json: async () => menu }); });
        }
    } });
    await ui.eval("refresh()");
    ui.eval("openDish('fried-chicken')");
    delayMenu = true;
    const beforeStart = ui.eval("refresh()");
    await ui.eval("beginEnvironment()");
    release();
    await beforeStart;
    assert.equal(ui.eval("state.order.id"), "order");

    ui.setMenu({ order: { id: "order", recipe: "sdk", path: "attendee", resources: [] } });
    delayMenu = true;
    const beforeFinish = ui.eval("refresh()");
    await ui.get("finish").handlers.click();
    release();
    await beforeFinish;
    assert.equal(ui.eval("state.order"), null);
    assert.equal(ui.eval("state.selection"), null);
});

test("environment creation is a separate explicit action, with errors kept visible", async () => {
    const ui = renderer();
    ui.setMenu({ environmentEnabled: true });
    await ui.eval("refresh()");
    ui.eval("openDish('fried-chicken')");
    await ui.eval("beginEnvironment()");
    const starts = ui.requests.filter((r) => r.path === "/api/create");
    assert.equal(starts.length, 1);
    assert.equal(JSON.parse(starts[0].options.body).dish, "fried-chicken");
    assert.match(ui.get("order").innerHTML, /YOUR ORDER/);
    const blocked = renderer({ startError: "No prepared environment" });
    await blocked.eval("refresh()");
    blocked.eval("openDish('fried-chicken')");
    await blocked.eval("beginEnvironment()");
    assert.equal(blocked.get("notice").textContent, "No prepared environment");
    assert.match(blocked.get("order").innerHTML, /LAB GUIDE/);
    assert.equal(blocked.eval("state.order"), null);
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
    ui.eval("openDish('fried-chicken')");
    await ui.eval("beginEnvironment()");
    assert.equal(ui.requests.filter((r) => r.path === "/api/create").length, 1);
    ui.eval("openDish('fusilli')");
    assert.match(ui.get("order").innerHTML, /Finish your open order/);
    assert.equal(ui.eval("state.order.id"), "order");
    ui.eval("returnToOrder()");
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
    ui.setMenu({ order: { id: "owned", recipe: "sdk", path: "attendee", resources: [] } });
    await ui.eval("refresh()");
    await ui.eval("startCamera()");
    assert.equal(requested, 0);
    ui.get("back-menu").handlers.click();
    assert.equal(ui.get("scan").hidden, false);
    await ui.eval("startCamera()");
    assert.equal(requested, 1);
    assert.equal(ui.eval("state.order.id"), "owned");
    ui.eval("openDish('fusilli')");
    assert.equal(stopped, 1);
    assert.equal(ui.eval("state.order.id"), "owned");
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
