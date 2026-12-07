const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "static", "app.js"), "utf8");
const content = JSON.parse(readFileSync(join(__dirname, "..", "content", "labs.json"), "utf8"));
const settle = () => new Promise(setImmediate);

async function launcher(getUserMedia = async () => ({ getTracks: () => [] }), settings = {}, options = {}) {
  const elements = new Map();
  function element() {
    return {
      hidden: true,
      innerHTML: "",
      dataset: {},
      handlers: {},
      addEventListener(type, handler) { this.handlers[type] = handler; },
      querySelectorAll(selector) {
        const attribute = { ".menu-item": "dish", "button[data-copy]": "copy", "button[data-send]": "send" }[selector];
        if (!attribute) return [];
        this.buttons ||= new Map();
        if (this.buttons.get(attribute)?.html !== this.innerHTML) {
          const buttons = [...this.innerHTML.matchAll(new RegExp(`data-${attribute}="([^"]+)"`, "g"))].map((match) => {
            const button = element();
            button.dataset[attribute] = match[1];
            return button;
          });
          this.buttons.set(attribute, { html: this.innerHTML, buttons });
        }
        return this.buttons.get(attribute).buttons;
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
    window: { addEventListener() {}, scrollTo() {}, location: { hash: options.hash ?? "#copilot=test" } },
    URLSearchParams,
    navigator: { mediaDevices: { getUserMedia }, clipboard: { writeText: options.copy } },
    fetch: async (path, request) => {
      requests.push(path);
      if (path === "/api/copilot") return options.send(JSON.parse(request.body), request.headers);
      if (path === "/api/print" && options.receipt) return options.receipt();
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
    { canvas: true, qr_enabled: true });
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(page.elements.get("app").querySelectorAll(".menu-item").length, 4);
  assert.doesNotMatch(page.elements.get("app").innerHTML, /back-to-scan/);
  page.run("renderScan()");
  await page.run("scanner.start({}, {})");
  page.run("scanner.found('fusilli')");
  assert.equal(page.run("state.screen"), "menu");
  page.run("renderIntro('fusilli')");
  await page.run("endLab()");
  assert.equal(page.run("state.screen"), "menu");
  assert.equal(requests, 0);
});

test("canvas chat buttons await acceptance, suppress duplicate taps, and retain quiz entry", async () => {
  let accept;
  const sent = [];
  const page = await launcher(undefined, { canvas: true }, {
    send: (body, headers) => {
      sent.push({ body, headers });
      return new Promise((resolve) => { accept = resolve; });
    },
  });
  page.run("renderIntro('fusilli'); renderExplore()");
  const button = page.elements.get("app").querySelectorAll("button[data-send]")[1];
  const pending = button.handlers.click();
  await button.handlers.click();
  assert.equal(sent.length, 1);
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "Sending…");
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0].body)), { dish: "fusilli", index: 4 });
  assert.equal(sent[0].headers.Authorization, "Bearer test");
  assert.equal(page.run("state.screen"), "explore");
  accept({ ok: true, json: async () => ({ messageId: "accepted-message" }) });
  await pending;
  assert.equal(button.textContent, "Sent");
  assert.equal(button.disabled, false);
  assert.equal(page.run("state.screen"), "explore");
  page.click("ready");
  assert.equal(page.run("state.screen"), "quiz");
  assert.equal(page.run("state.question"), 0);
});

test("failed or unattached canvas sends show errors without clipboard fallback or advancement", async () => {
  for (const hash of ["", "#copilot=test"]) {
    let copies = 0;
    const page = await launcher(undefined, { canvas: true }, {
      hash, copy: () => { copies++; },
      send: async () => ({ ok: false, json: async () => ({ error: "Connection lost; check the conversation." }) }),
    });
    page.run("renderIntro('fusilli'); renderExplore()");
    const button = page.elements.get("app").querySelectorAll("button[data-send]")[0];
    await button.handlers.click();
    assert.equal(button.textContent, "Send to Copilot");
    assert.equal(button.disabled, false);
    const error = page.elements.get("send-msg-3");
    assert.equal(error.hidden, false);
    assert.match(error.textContent, hash ? /Connection lost/ : /native Copilot canvas/);
    assert.equal(page.run("state.screen"), "explore");
    assert.equal(copies, 0);
  }
});

test("only catalog chat prompts use native sending; the command and standalone prompts still copy", async () => {
  for (const canvas of [false, true]) {
    const copied = [];
    const sent = [];
    const page = await launcher(undefined, { canvas }, {
      copy: async (text) => copied.push(text),
      send: async (body) => {
        sent.push(JSON.parse(JSON.stringify(body)));
        return { ok: true, json: async () => ({ messageId: "accepted" }) };
      },
    });
    let chatButtons = 0;
    for (const dish of content.dishes) {
      page.run(`renderIntro(${JSON.stringify(dish.id)}); renderExplore()`);
      const app = page.elements.get("app");
      chatButtons += app.querySelectorAll("button[data-send]").length;
      for (const button of app.querySelectorAll("button[data-send]")) await button.handlers.click();
      for (const button of app.querySelectorAll("button[data-copy]")) await button.handlers.click();
      if (canvas && dish.id === "fusilli") {
        assert.doesNotMatch(app.innerHTML, /Use this chat|Open the app|Start a chat/);
        assert.doesNotMatch(app.innerHTML, /fusilli-new-chat|paste it into/);
      }
    }
    assert.equal(chatButtons, canvas ? 4 : 0);
    assert.deepEqual(sent, canvas ? [
      { dish: "fusilli", index: 3 }, { dish: "fusilli", index: 4 },
      { dish: "fried-chicken", index: 2 }, { dish: "fried-chicken", index: 3 },
    ] : []);
    assert.deepEqual(copied, canvas ? ["uv run main.py"] : content.dishes.flatMap(d => d.steps.filter(s => s.prompt).map(s => s.prompt)));
  }
});

test("canvas omits completed setup without empty list items or changing starter actions", async () => {
  for (const canvas of [false, true]) {
    const page = await launcher(undefined, { canvas });
    for (const [dish, visible] of [
      ["fusilli", ["Turn on Fusion", "Ask about Fusion", "Compare two patterns", "See the models"]],
      ["fried-chicken", ["Open VS Code", "Ask about the tool", "Ask about the menu", "Optional: run the sample"]],
    ]) {
      page.run(`renderIntro(${JSON.stringify(dish)}); renderExplore()`);
      const html = page.elements.get("app").innerHTML;
      const titles = [...html.matchAll(/<div class="step-title">(.*?)<\/div>/g)].map(match => match[1]);
      assert.deepEqual(titles, canvas ? visible : content.dishes.find(d => d.id === dish).steps.map(s => s.text));
      assert.equal((html.match(/<li>/g) || []).length, titles.length, "each visible card occupies one numbered list item");
      if (dish === "fried-chicken") assert.match(html, /data-step="0">Open in VS Code/);
      if (!canvas && dish === "fusilli") assert.match(html, /steps\/fusilli-new-chat.png/);
    }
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

test("canvas displays its receipt and rank without printer copy and resets for the next guest", async () => {
  const image = "data:image/png;base64,receipt";
  const page = await launcher(undefined, { canvas: true }, {
    receipt: async () => ({ ok: true, json: async () => ({ status: "rendered", image }) }),
  });
  page.run("state.dish = state.dishes.fusilli; state.hints = [0, 1, 0]; renderWrap()");
  page.click("chore-0");
  await page.click("next");
  assert.equal(page.elements.get("print-title").textContent, "Your receipt");
  assert.match(page.elements.get("feed").innerHTML, /src="data:image\/png;base64,receipt"/);
  assert.match(page.elements.get("feed").innerHTML, /Sous chef/);
  assert.doesNotMatch(page.elements.get("print-body").innerHTML, /printer|print again|on its way/);
  assert.equal(page.requests.filter(path => path === "/api/complete").length, 1);
  assert.equal(page.requests.filter(path => path === "/api/print").length, 1);
  assert.ok(!page.requests.includes("/api/printer"));
  await page.click("next");
  assert.equal(page.run("state.screen"), "menu");
});

test("canvas receipt errors stay truthful without offering a printer retry", async () => {
  for (const result of [
    { ok: false, json: async () => ({ error: "Cannot render receipt." }) },
    { ok: true, json: async () => ({ status: "rendered" }) },
  ]) {
    const page = await launcher(undefined, { canvas: true }, { receipt: async () => result });
    await page.run("state.dish = state.dishes.fusilli; state.hints = [0, 0, 0]; renderPrint()");
    assert.equal(page.elements.get("print-title").textContent, "The receipt could not be displayed");
    const body = page.elements.get("print-body").innerHTML;
    assert.match(body, /Cannot render receipt|image was not generated/);
    assert.doesNotMatch(body, /printer|print again/);
    await page.click("next");
    assert.equal(page.run("state.screen"), "menu");
  }
});
