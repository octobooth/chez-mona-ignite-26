const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "static", "app.js"), "utf8");
const content = JSON.parse(readFileSync(join(__dirname, "..", "content", "labs.json"), "utf8"));
const settle = () => new Promise(setImmediate);

async function launcher(getUserMedia = async () => ({ getTracks: () => [] }), settings = {}) {
  const elements = new Map();
  function element() {
    return {
      hidden: true,
      innerHTML: "",
      dataset: {},
      handlers: {},
      addEventListener(type, handler) { this.handlers[type] = handler; },
      querySelectorAll(selector) {
        if (selector !== ".menu-item") return [];
        if (this.menuHTML !== this.innerHTML) {
          this.menuHTML = this.innerHTML;
          this.menuButtons = [...this.innerHTML.matchAll(/data-dish="([^"]+)"/g)].map((match) => {
            const button = element();
            button.dataset.dish = match[1];
            return button;
          });
        }
        return this.menuButtons;
      },
      play: async () => {},
    };
  }
  const requests = [];
  const context = vm.createContext({
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      createElement: element,
    },
    window: { addEventListener() {}, scrollTo() {} },
    navigator: { mediaDevices: { getUserMedia } },
    fetch: async (path) => {
      requests.push(path);
      return {
        ok: true,
        json: async () => path === "/api/labs"
          ? { dishes: content.dishes, station: { idle_seconds: { default: 120, explore: 600, prompt: 30 }, ...settings } }
          : {},
      };
    },
    console,
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
  });
  vm.runInContext(source, context);
  await settle();
  return {
    elements,
    requests,
    run: (code) => vm.runInContext(code, context),
    click: (id) => elements.get(id).handlers.click(),
  };
}

test("canvas starts and resets at the original chooser without requesting a camera", async () => {
  let requests = 0;
  const page = await launcher(async () => { requests++; return { getTracks: () => [] }; },
    { canvas: true, qr_enabled: false });
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(page.elements.get("app").querySelectorAll(".menu-item").length, 4);
  assert.doesNotMatch(page.elements.get("app").innerHTML, /back-to-scan/);
  page.run("renderScan()");
  assert.equal(page.run("state.screen"), "menu");
  page.run("renderIntro('fusilli')");
  await page.run("endLab()");
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(requests, 0);
});

test("canvas scanning is opt-in and disabling it stops a pending camera request", async () => {
  let requests = 0;
  let stops = 0;
  let resolveCamera;
  const settings = { canvas: true, qr_enabled: false };
  const page = await launcher(() => {
    requests++;
    return new Promise((resolve) => { resolveCamera = resolve; });
  }, settings);
  settings.qr_enabled = true;
  await page.run("refreshCanvasQr()");
  assert.equal(requests, 0, "enabling scanning must not open the camera");
  page.click("back-to-scan");
  assert.equal(requests, 1);
  settings.qr_enabled = false;
  await page.run("refreshCanvasQr()");
  resolveCamera({ getTracks: () => [{ stop() { stops++; } }] });
  await settle();
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(stops, 1);
  assert.doesNotMatch(page.elements.get("app").innerHTML, /back-to-scan/);
});

test("enabled canvas scanning and direct selection open identical original lab intros", async () => {
  const page = await launcher(undefined, { canvas: true, qr_enabled: true });
  assert.equal(page.run("state.screen"), "menu");
  for (const dish of content.dishes) {
    page.run(`renderMenu(); app.querySelectorAll(".menu-item").find(b => b.dataset.dish === ${JSON.stringify(dish.id)}).handlers.click()`);
    const manual = page.elements.get("app").innerHTML;
    page.run(`renderScan(); scanner.found(${JSON.stringify(dish.id)})`);
    assert.equal(page.elements.get("app").innerHTML, manual);
    await page.run("endLab()");
    assert.equal(page.run("state.screen"), "menu");
  }
});

test("visible picker lists every lab and opens the same intro as scanning", async () => {
  const page = await launcher();
  assert.match(page.elements.get("app").innerHTML, /<button id="choose-lab">Manually select a lab instead/);
  const requestsBefore = page.requests.length;
  for (const dish of content.dishes) {
    page.click("choose-lab");
    assert.equal(page.run("state.screen"), "menu");
    assert.equal(page.run("progress.hidden"), true);
    const menu = page.elements.get("app");
    assert.equal(menu.querySelectorAll(".menu-item").length, content.dishes.length);
    assert.match(menu.innerHTML, /Choose a dish based on what you/);
    page.run(`
      app.querySelectorAll(".menu-item")
        .find((button) => button.dataset.dish === ${JSON.stringify(dish.id)})
        .handlers.click();
    `);
    assert.equal(page.run("state.screen"), "intro");
    assert.equal(page.run("state.dish.id"), dish.id);
    const manualIntro = menu.innerHTML;
    assert.match(manualIntro, /You'll learn/);
    assert.equal((manualIntro.match(/<li>/g) || []).length, dish.about.length);
    page.run(`renderScan(); scanner.found(${JSON.stringify(dish.id)});`);
    assert.equal(menu.innerHTML, manualIntro);
    page.run("renderScan()");
  }
  assert.equal(page.requests.length, requestsBefore, "selection must not start a session or print a ticket");
});

test("manual selection stops the camera and returning to scan restarts it", async () => {
  let starts = 0;
  let stops = 0;
  const page = await launcher(async () => {
    starts++;
    return { getTracks: () => [{ stop() { stops++; } }] };
  });
  assert.equal(starts, 1);
  page.click("choose-lab");
  assert.equal(stops, 1);
  assert.equal(page.run("scanner.running"), false);
  page.click("back-to-scan");
  await settle();
  assert.equal(starts, 2);
  assert.equal(page.run("state.screen"), "scan");
  assert.equal(page.run("state.dish"), null);
});

test("a pending camera request is stopped after opening the picker", async () => {
  let resolveCamera;
  let stops = 0;
  const page = await launcher(() => new Promise((resolve) => { resolveCamera = resolve; }));
  page.click("choose-lab");
  resolveCamera({ getTracks: () => [{ stop() { stops++; } }] });
  await settle();
  assert.equal(stops, 1);
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(page.run("scanner.running"), false);
});

test("camera failure points guests to the visible picker", async () => {
  const page = await launcher(async () => { throw new Error("Permission denied"); });
  const message = page.elements.get("camera-msg");
  assert.equal(message.hidden, false);
  assert.match(message.textContent, /Manually select a lab instead/);
  assert.doesNotMatch(message.textContent, /Ctrl|Staff/);
  page.click("choose-lab");
  assert.equal(page.run("state.screen"), "menu");
});

test("cleanup checklist gates the receipt", async () => {
  const page = await launcher();
  const dish = content.dishes.find((d) => d.start.type !== "sdk" && d.wrap_up.length);
  page.run(`state.dish = state.dishes[${JSON.stringify(dish.id)}]; state.hints = [1, 1]; renderWrap();`);
  await settle();
  const html = page.elements.get("app").innerHTML;
  assert.match(html, /Clean your station/);
  assert.doesNotMatch(html, /class="stamp"/);
  assert.match(html, /id="next" disabled>Check, please!/);
  dish.wrap_up.forEach((_, i) => page.click(`chore-${i}`));
  assert.equal(page.elements.get("next").disabled, false);
  page.click("chore-0");
  assert.equal(page.elements.get("next").disabled, true);
});

test("sdk cleanup is a manual chore", async () => {
  const page = await launcher();
  const dish = content.dishes.find((d) => d.start.type === "sdk");
  const before = page.requests.length;
  page.run(`state.dish = state.dishes[${JSON.stringify(dish.id)}]; state.hints = [0, 0]; renderWrap();`);
  await settle();
  assert.ok(!page.requests.slice(before).includes("/api/session/end"));
  assert.match(page.elements.get("app").innerHTML, /id="next" disabled>/);
  dish.wrap_up.forEach((_, i) => page.click(`chore-${i}`));
  assert.equal(page.elements.get("next").disabled, false);
});

test("receipt screen shows the printed check with the rank stamp", async () => {
  const page = await launcher();
  const dish = content.dishes[0];
  page.run(`state.dish = state.dishes[${JSON.stringify(dish.id)}]; state.hints = [0, 0]; renderPrint();`);
  await settle();
  assert.ok(page.requests.includes("/api/print"));
  assert.match(page.elements.get("feed").innerHTML, /You earned<strong>Head chef<\/strong>/);
  assert.equal(page.elements.get("print-title").textContent, "Your receipt is on its way");
  assert.match(page.elements.get("print-body").innerHTML, /id="next">Next guest/);
});
