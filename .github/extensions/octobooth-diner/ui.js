"use strict";
const element = (id) => document.getElementById(id);
const access = new URLSearchParams(location.hash.slice(1)).get("access") || sessionStorage.getItem("diner-access");
if (access) sessionStorage.setItem("diner-access", access);
if (location.hash) history.replaceState(null, "", "/");
let client;
let refreshVersion = 0;
const state = { dishes: [], path: "attendee", selection: null, visit: null, legacyOrder: null, sdkSource: "", dipSource: "", qrEnabled: false, stream: null, generation: 0, starting: false, sending: false };
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const notify = (message) => {
    const notice = element("notice");
    const changed = notice.textContent !== message;
    notice.textContent = message;
    notice.hidden = !message;
    if (message && changed) notice.scrollIntoView({ block: "nearest" });
};
async function api(path, body) {
    const response = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
}
function stopCamera() {
    state.generation++;
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
    element("video").srcObject = null;
    element("video").hidden = true;
}
function setQr(enabled) {
    state.qrEnabled = enabled;
    element("scan").hidden = !enabled || Boolean(state.selection) || state.path === "staff";
    if (!enabled || element("scan").hidden) stopCamera();
}
function renderMenu() {
    element("attendee").setAttribute("aria-pressed", String(state.path === "attendee"));
    element("staff").setAttribute("aria-pressed", String(state.path === "staff"));
    element("menu-section").hidden = Boolean(state.selection);
    element("order").hidden = !state.selection;
    element("create-visit").hidden = Boolean(state.visit || state.legacyOrder || state.selection);
    element("visit-intro").hidden = element("create-visit").hidden;
    element("visit").hidden = Boolean(state.selection && !state.visit && !state.legacyOrder);
    element("visit-workspace").hidden = !state.visit;
    element("visit-workspace").innerHTML = state.visit ? `<p>Your visit workspace: <code>${escape(state.visit.workspace)}</code></p><p>Open any dish. Your work stays here until you finish this visit.</p>` : "";
    element("finish-visit").hidden = !state.visit;
    element("finish-legacy").hidden = !state.legacyOrder;
    for (const id of ["create-visit", "finish-visit", "finish-legacy"]) element(id).disabled = state.starting;
    setQr(state.qrEnabled);
    element("menu").innerHTML = state.dishes.map((dish, index) => `
        <article class="dish">
          <span class="number" aria-hidden="true">0${index + 1}</span>
          <p class="tag">${escape(dish.tag)}</p>
          <h3>${escape(dish.name)}</h3><p>${escape(dish.description)}</p>
          ${state.path === "staff" && dish.variants.length ? `<label><span class="tag">Chef's variations</span><select id="recipe-${dish.id}" aria-label="${escape(dish.name)} variation">${dish.variants.map((v) => `<option value="${v.recipe}">${escape(v.label)}</option>`).join("")}</select></label>` : ""}
          <div class="dish-actions">
            ${state.visit ? `<button data-enter="${dish.id}">Open dish <span aria-hidden="true">↗</span></button>` : ""}
            <button class="${state.visit ? "read-guide" : ""}" data-dish="${dish.id}">Read the guide</button>
          </div>
        </article>`).join("");
    element("menu").querySelectorAll("[data-dish]").forEach((button) => {
        button.addEventListener("click", () => openDish(button.dataset.dish));
    });
    element("menu").querySelectorAll("[data-enter]").forEach((button) => {
        button.addEventListener("click", () => enterDish(button.dataset.enter));
    });
}
function safeLink(url, text) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !["github.com", "docs.github.com", "github.github.com"].includes(parsed.hostname) && !parsed.hostname.endsWith(".github.io")) throw new Error("Unexpected resource link.");
    return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>`;
}
function renderGuide() {
    const dish = state.dishes.find((item) => item.id === state.selection?.dish);
    if (!dish) throw new Error("Choose a dish from the menu.");
    const order = state.visit?.orders.find((row) => row.recipe === state.selection.recipe) ||
        (state.legacyOrder?.recipe === state.selection.recipe ? state.legacyOrder : null);
    renderMenu();
    const localPractice = state.selection.recipe === dish.localRecipe;
    const attendeeSteps = localPractice ? dish.localAttendee : dish.attendee;
    const steps = state.path === "staff" ? [...attendeeSteps, ...dish.staff] : attendeeSteps;
    const links = (order?.resources || []).map((resource) => {
        if (resource.kind === "local") return `<p>Your own starter folder: <code>${escape(resource.path)}</code></p>`;
        return safeLink(resource.url, resource.repo) +
            (resource.pagesUrl ? safeLink(resource.pagesUrl, "Open the deployed game") : "") +
            (resource.pulls || []).map((pr) => safeLink(pr.url, `Inspect PR #${pr.number}`)).join("");
    }).join("");
    const practice = dish.practice;
    const variant = dish.variants.find((item) => item.recipe === state.selection.recipe);
    element("order").innerHTML = `<button id="back-menu">Back to the menu</button>
        <p class="eyebrow">${order ? "YOUR ORDER" : "LAB GUIDE"}</p><h2>${escape(dish.name)}</h2>
        ${state.path === "staff" && variant ? `<p>Chef's variation: <strong>${escape(variant.label)}</strong></p>` : ""}
        ${order ? `<div class="resources">${links}</div>` : `<p>Explore the instructions below. No environment is attached to this guide.</p>`}
        ${practice ? `<section class="practice"><h3>Try it in Copilot</h3><p>${escape(practice.intro)}</p>
            ${practice.prompts.map((prompt, index) => `<label for="prompt-${index}">${escape(prompt.label)}</label>
                <textarea id="prompt-${index}" rows="6" readonly>${escape(prompt.text)}</textarea>
                <button data-run="${index}" ${state.sending ? "disabled" : ""}>Run in Copilot</button>`).join("")}
            <p id="run-status" role="status">Run this exercise in the Copilot conversation attached to this canvas.</p></section>` : ""}
        <h3>${localPractice ? "Local remediation exercise (no scanner or deployment)" : dish.recipe === "sdk" ? "Starter walkthrough" : "With a prepared environment"}</h3>
        <ol>${steps.map((text) => `<li>${escape(text)}</li>`).join("")}</ol>
        ${localPractice ? `<details><summary>With existing authorized GitHub findings</summary><ol>${dish.attendee.map((text) => `<li>${escape(text)}</li>`).join("")}</ol></details>` : ""}
        ${dish.recipe === "sdk" ? `<details><summary>Read the bundled starter (read-only)</summary><pre><code>${escape(state.sdkSource)}</code></pre></details>` : ""}
        <p>${safeLink(dish.learn, "Keep exploring")}</p>
        ${dish.id === "fusilli" ? "<p>This chat exercise needs no repository or additional environment.</p>" :
            !order ? `<p>${state.visit ? "Use Open dish on the menu when you want to attach this lab to your visit." : "Create environment on the main menu to start your visit. Reading this guide does not create resources."}</p>` : ""}
        ${order ? "<p>Switch dishes freely; your work stays in this visit. Finish visit retires all its resources without deleting or reusing them.</p>" : ""}`;
    element("back-menu").addEventListener("click", () => {
        if (state.starting) return;
        state.selection = null;
        notify("");
        renderMenu();
    });
    element("order").querySelectorAll("[data-run]").forEach((button) => {
        button.addEventListener("click", () => runPrompt(Number(button.dataset.run)));
    });
}
async function runPrompt(index) {
    if (state.sending || !state.selection) return;
    state.sending = true;
    const status = element("run-status");
    const buttons = element("order").querySelectorAll("[data-run]");
    buttons.forEach((button) => { button.disabled = true; });
    status.textContent = "Sending to Copilot...";
    try {
        await api("/api/run", { dish: state.selection.dish, index });
        status.textContent = "Sent to this Copilot conversation. Its response appears in chat.";
    } catch (error) {
        status.textContent = error.message;
    } finally {
        state.sending = false;
        element("order").querySelectorAll("[data-run]").forEach((button) => { button.disabled = false; });
    }
}
function openDish(id, recipe) {
    if (state.starting) return;
    const dish = state.dishes.find((item) => item.id === id);
    if (!dish) throw new Error("Choose a dish from the menu.");
    state.selection = { dish: id, recipe: recipe || element(`recipe-${id}`)?.value || dish.localRecipe || dish.recipe };
    stopCamera();
    notify("");
    renderGuide();
    element("order").scrollIntoView({ behavior: "smooth" });
}
async function changeVisit(finish = false) {
    if (state.starting) return;
    state.starting = true;
    refreshVersion++;
    notify("");
    renderMenu();
    try {
        if (finish) {
            await api("/api/visit/finish", { id: state.visit.id });
            state.visit = null;
        } else state.visit = await api("/api/visit", {});
        state.selection = null;
    } catch (error) { notify(error.message); }
    finally {
        state.starting = false;
        renderMenu();
    }
}
async function enterDish(id) {
    if (state.starting) return;
    openDish(id);
    if (!state.visit || id === "fusilli" || state.visit.orders.some((row) => row.recipe === state.selection.recipe)) return;
    state.starting = true;
    refreshVersion++;
    renderMenu();
    element("order").querySelectorAll("button").forEach((button) => { button.disabled = true; });
    try {
        const result = await api("/api/visit/dish", { visit: state.visit.id, dish: id, path: state.path, recipe: state.selection.recipe });
        state.visit = result.visit;
        if (result.order) state.selection.recipe = result.order.recipe;
    } catch (error) { notify(error.message); }
    finally {
        state.starting = false;
        renderGuide();
    }
}
// Existing Chez Mona tickets contain only the dish ID; use the bundled jsQR decoder.
function decodeTicket(raw) {
    const id = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
    return state.dishes.some((dish) => dish.id === id) ? id : null;
}
async function startCamera() {
    if (!state.qrEnabled || state.selection || state.path !== "attendee") return;
    stopCamera();
    element("camera-notice").textContent = "";
    const generation = state.generation;
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (generation !== state.generation || !state.qrEnabled) { stream.getTracks().forEach((track) => track.stop()); return; }
        state.stream = stream;
        const video = element("video");
        video.srcObject = stream;
        video.hidden = false;
        await video.play();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const tick = () => {
            if (generation !== state.generation) return;
            if (video.readyState >= 2 && video.videoWidth) {
                const scale = Math.min(1, 960 / video.videoWidth);
                canvas.width = Math.round(video.videoWidth * scale);
                canvas.height = Math.round(video.videoHeight * scale);
                context.drawImage(video, 0, 0, canvas.width, canvas.height);
                const result = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
                if (result?.data) {
                    const id = decodeTicket(result.data);
                    if (id) { openDish(id); return; }
                    element("camera-notice").textContent = "That isn't a diner ticket. Try another ticket or select a dish below.";
                }
            }
            setTimeout(() => requestAnimationFrame(tick), 120);
        };
        tick();
    } catch (error) {
        if (generation !== state.generation) return;
        stopCamera();
        element("camera-notice").textContent = `Camera unavailable: ${error.message}. Select a dish below instead.`;
    }
}
for (const path of ["attendee", "staff"]) element(path).addEventListener("click", () => {
    if (state.starting) return;
    state.path = path;
    notify("");
    if (state.selection) {
        const dish = state.dishes.find((dish) => dish.id === state.selection.dish);
        state.selection.recipe = dish.localRecipe || dish.recipe;
        renderGuide();
    } else renderMenu();
});
element("create-visit").addEventListener("click", () => changeVisit());
element("finish-visit").addEventListener("click", () => changeVisit(true));
element("finish-legacy").addEventListener("click", async () => {
    if (state.starting) return;
    state.starting = true;
    refreshVersion++;
    try {
        await api("/api/finish", { id: state.legacyOrder.id, client });
        state.legacyOrder = null;
        notify("");
    } catch (error) { notify(error.message); }
    finally { state.starting = false; renderMenu(); }
});
element("camera").addEventListener("click", startCamera);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopCamera(); });
window.addEventListener("pagehide", stopCamera);
async function refresh() {
    const version = ++refreshVersion;
    let data;
    try { data = await api("/api/menu"); }
    catch (error) {
        if (version !== refreshVersion || state.starting) return;
        throw error;
    }
    if (version !== refreshVersion || state.starting) return;
    const first = !state.dishes.length;
    const visitChanged = JSON.stringify(state.visit) !== JSON.stringify(data.visit || null);
    const orderChanged = state.legacyOrder?.id !== data.order?.id;
    client = data.client;
    state.dishes = data.dishes;
    state.legacyOrder = data.order;
    state.visit = data.visit || null;
    state.sdkSource = data.sdkSource || "";
    state.dipSource = data.dipSource || "";
    element("event").textContent = data.event;
    setQr(data.qrEnabled);
    if (state.selection && (visitChanged || orderChanged)) renderGuide();
    else if (first || visitChanged || orderChanged) renderMenu();
}
refresh().catch((error) => notify(error.message));
setInterval(() => {
    if (!document.hidden && !state.starting) refresh().catch((error) => notify(error.message));
}, 5000);
