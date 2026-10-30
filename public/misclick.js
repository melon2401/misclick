// Misclick: add this to any website.
//   <script src="https://YOUR-SERVER/misclick.js" data-site="my-shop" async></script>
// It notices behaviour, never text: which field was edited, not what was typed.
// Add data-consent="wait" to do nothing until your cookie banner calls misclick.start().
(() => {
  const tag = document.currentScript, set = window.misclickConfig; // set: an AI visitor's browser (ai/visit.js)
  if (window.misclick || (!tag && !set)) return;
  const server = set ? "" : new URL(tag.src).origin, siteName = set ? set.site : tag.dataset.site || location.hostname;
  window.misclick = { start, stop() {} };
  if (navigator.globalPrivacyControl && !window.misclickConsent && !set) return; // the visitor asked not to be tracked
  if (set) document.addEventListener("DOMContentLoaded", start);
  else if (tag.dataset.consent !== "wait") start();

  function start() {
  window.misclick.start = () => {};
  const REACT_MS = 800; // how long a page has to react to a click
  const off = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { capture: true, passive: true, signal: off.signal });

  // ---------- sending ----------
  // A random id for this tab only. It disappears when the tab closes.
  let visitor;
  if (set) visitor = set.visitor;
  else try { visitor = sessionStorage.misclick ||= crypto.randomUUID(); } catch { visitor = crypto.randomUUID(); }
  let queue = [], timer = 0;
  function send(type, data = {}, t = Date.now()) {
    queue.push({ type, t, ...data });
    timer ||= setTimeout(flush, 400);
  }
  function pack() { const events = queue; queue = []; clearTimeout(timer); timer = 0; return JSON.stringify({ site: siteName, visitor, now: Date.now(), events }); }
  async function flush() {
    if (set) return window.misclickSend(pack());
    try {
      const r = await fetch(server + "/collect", { method: "POST", body: pack(), keepalive: true, credentials: "omit" });
      const { say } = await r.json();
      if (say) help(say);
    } catch {} // never let analytics break the site
  }
  const heart = setInterval(() => { if (!document.hidden) send("here"); }, 5000);
  function stop() { off.abort(); changes.disconnect(); net.disconnect(); clearInterval(poll); clearInterval(heart); }

  // ---------- a message from the company ----------
  function help(text) {
    document.getElementById("misclick-help")?.remove();
    const box = document.createElement("div"), root = box.attachShadow({ mode: "closed" });
    box.id = "misclick-help";
    root.innerHTML = `<style>
      div{position:fixed;right:20px;bottom:20px;z-index:2147483647;max-width:min(320px,calc(100vw - 40px));box-sizing:border-box;padding:16px 18px;background:#fff;color:#141114;border:2px solid #141114;border-radius:10px;font:16px/1.45 system-ui,sans-serif}
      button{margin-top:10px;font:600 14px system-ui;padding:8px 14px;border:0;border-radius:6px;background:#141114;color:#fff;cursor:pointer}</style>
      <div role="status"><span></span><br><button>Close</button></div>`;
    root.querySelector("span").textContent = text;
    root.querySelector("button").onclick = () => box.remove();
    document.body.append(box);
    send("helped");
  }

  // ---------- naming things ----------
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const short = (s) => (s.length > 40 ? s.slice(0, 38).trimEnd() + "…" : s);
  const CLICKABLE = 'a[href],button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=switch],[onclick],input[type=submit],input[type=button],input[type=image]';
  const FIELD = 'input:not([type=submit]):not([type=button]):not([type=image]),textarea,select,[contenteditable=""],[contenteditable=true]';
  function buttonName(el) {
    const img = el.querySelector?.("img[alt]");
    const isButtonInput = el.tagName === "INPUT";
    if (!el.matches?.(CLICKABLE) && clean(el.innerText).length > 40) return "a blank area";
    return short(clean(el.getAttribute?.("aria-label")) || (isButtonInput ? clean(el.value) : clean(el.innerText)) ||
      clean(el.title) || clean(img?.alt) || (el.tagName === "A" ? "a link" : el.matches?.(CLICKABLE) ? "a button" : "this spot"));
  }
  function fieldName(el) {
    const by = el.getAttribute("aria-labelledby");
    return short(clean(el.getAttribute("aria-label")) || clean(by && document.getElementById(by.split(" ")[0])?.innerText) ||
      clean(el.labels?.[0]?.innerText) || clean(el.placeholder) || clean(el.name) || "a text box");
  }
  const shown = (el) => el.getClientRects && el.getClientRects().length > 0;

  // ---------- pages ----------
  const address = () => location.origin + location.pathname + (/^#!?\//.test(location.hash) ? location.hash.split("?")[0] : "");
  let here = "";
  function pageName() { // the main heading, or the title without the site's name
    const h = [...document.querySelectorAll("h1")].map((x) => clean(x.innerText)).find((x) => x && x.length <= 40);
    return h || short(clean(document.title).split(/ [-–—|·] /)[0]) || location.pathname;
  }
  function page() {
    here = address();
    send("page", { url: here, title: pageName() });
  }
  // Single-page apps swap pages without loading, so the address is checked too.
  const poll = setInterval(() => { if (address() !== here) { moved = Date.now(); setTimeout(page, 150); here = address(); } }, 250);

  // ---------- did the page react? ----------
  let moved = 0, scrolled = 0, focused = 0, fetched = 0, left = 0;
  const recent = []; // [time, element] of page changes
  let touched = 0;   // last click or key press
  const restless = new WeakMap(); // elements that change by themselves, like carousels and clocks
  const background = new Set();
  const site = (h) => h.split(".").slice(-2).join(".");
  const net = new PerformanceObserver((list) => {
    for (const r of list.getEntries()) {
      if (r.initiatorType !== "fetch" && r.initiatorType !== "xmlhttprequest") continue;
      try {
        const u = new URL(r.name), started = performance.timeOrigin + r.startTime;
        if (u.origin === server && u.pathname === "/collect") continue; // that's Misclick itself
        if (site(u.hostname) !== site(location.hostname)) continue;
        if (started - touched > 1500) background.add(u.pathname); // the page does this by itself
        else if (!background.has(u.pathname)) fetched = Math.max(fetched, started);
      } catch {}
    }
  });
  try { net.observe({ type: "resource" }); } catch {}

  const ERROR = '[role=alert],[aria-live=assertive],[aria-invalid=true],.is-invalid,.invalid-feedback,.error,.error-message,.form-error,.field-error,.has-error,.alert-danger';
  const changes = new MutationObserver((list) => {
    const t = Date.now();
    for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (el && t - touched > 1500) restless.set(el, (restless.get(el) || 0) + 1);
      recent.push([t, el]);
      if (lastTry && t - lastTry.t < 3000) looksWrong(m, el, t);
    }
    if (recent.length > 600) recent.splice(0, recent.length - 400);
  });
  changes.observe(document, { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["class", "style", "hidden", "open", "aria-expanded", "aria-invalid", "aria-selected", "aria-pressed", "aria-checked", "aria-hidden", "disabled", "src", "data-state"] });

  // Old-style pop-ups are a reaction too, and they don't change the page.
  let popped = 0;
  for (const kind of ["alert", "confirm", "prompt"]) { const was = window[kind]; if (typeof was === "function") window[kind] = function (...a) { popped = Date.now(); return was.apply(window, a); }; }

  // A link to nowhere ("#") often throws the visitor back to the top. That isn't a real reaction.
  function deadLink(el) {
    const href = el.closest("a[href]")?.getAttribute("href") || "";
    return href.startsWith("#") && !/^#!?\//.test(href) && !document.getElementById(href.slice(1)) && !document.getElementsByName(href.slice(1)).length;
  }
  function reaction(el, t) {
    if (popped >= t || moved >= t || (scrolled >= t && !deadLink(el)) || focused >= t || fetched >= t || left >= t) return "page";
    let inside = 0;
    for (const [when, node] of recent) {
      if (when < t || !node) continue;
      if (el.contains(node)) inside++;
      else if ((restless.get(node) || 0) < 2) return "page";
    }
    return inside ? "self" : "none";
  }

  // ---------- clicks ----------
  function report(el, e, extra) {
    const t = Date.now(), label = buttonName(el), x = Math.round(e.clientX), y = Math.round(e.clientY);
    const clickable = extra.disabled || el.matches(CLICKABLE) || getComputedStyle(el).cursor === "pointer";
    const key = label + "@" + Math.round((x + scrollX) / 60) + "," + Math.round((y + scrollY) / 60);
    const href = el.closest("a[href]")?.getAttribute("href") || "";
    const goes = href && !/^(#|javascript:)/i.test(href);
    // `key` uses the element's own spot, not the cursor's, when there is a real button.
    const id = clickable ? label : key;
    const say = (r) => send("click", { key: id, label, x, y, clickable, reaction: r, ...extra }, t);
    if (goes) say("page"); else if (extra.disabled) say("none"); else { const from = t - pressed < 1000 ? pressed : t; setTimeout(() => say(reaction(el, from)), REACT_MS); }
  }
  // On window, so Misclick hears it before the page's own code reacts. Some menus already react to the press.
  let pressed = 0, blocked = 0;
  on(window, "pointerdown", () => { pressed = touched = Date.now(); });
  on(window, "click", (e) => {
    if (!e.isTrusted) return;
    touched = Date.now();
    if (touched - blocked < 600) return; // already reported as a switched-off button
    const raw = e.composedPath()[0];
    if (!(raw instanceof Element) || e.target.closest?.("#misclick-help,#misclick-bar")) return;
    const el = raw.closest(CLICKABLE) || raw;
    lastTry = { t: Date.now(), name: buttonName(el) };
    if (el.closest(FIELD) || el.closest("label,video,audio,canvas,iframe") || el.matches("html,body")) return;
    // Triple-clicking to select text is not frustration.
    if (!el.matches(CLICKABLE) && String(getSelection()).trim()) return;
    report(el, e, {});
  });
  // Switched-off buttons get no click event, and some let clicks fall through, so check by position.
  on(document, "pointerdown", (e) => {
    if (e.target.closest?.("#misclick-help,#misclick-bar")) return;
    for (const el of document.querySelectorAll(":is(button,a,input,[role=button]):is(:disabled,.disabled,[aria-disabled=true])")) {
      const b = el.getBoundingClientRect();
      if (b.width && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom && el.matches(CLICKABLE)) { blocked = Date.now(); return report(el, e, { disabled: true }); }
    }
  });

  // ---------- errors ----------
  let lastTry = null, lastProblem = 0;
  function problem(el, t) {
    if (t - lastProblem < 600) return; // one failed attempt often marks several fields
    lastProblem = t;
    const field = el?.matches?.(FIELD) ? el : el?.querySelector?.('[aria-invalid=true],.is-invalid');
    send("problem", { after: lastTry?.name || "The form", field: field?.matches?.(FIELD) ? fieldName(field) : "" }, t);
  }
  function looksWrong(m, el, t) {
    if (m.type === "childList") {
      for (const n of m.addedNodes) {
        const node = n.nodeType === 1 ? n : n.parentElement;
        const bad = node && (node.matches(ERROR) ? node : n.nodeType === 1 ? node.querySelector(ERROR) : node.closest(ERROR));
        if (bad && shown(bad) && (clean(bad.innerText) || bad.matches(FIELD))) return problem(bad, t);
      }
    } else if (el?.matches?.(ERROR) && shown(el) && (clean(el.innerText) || el.matches(FIELD))) problem(el, t);
  }
  on(document, "invalid", (e) => { lastTry ||= { t: Date.now(), name: "The form" }; problem(e.target, Date.now()); });
  on(document, "submit", () => send("submit"));

  // ---------- fields (counts only, never the text) ----------
  const fields = new WeakMap();
  const stats = (el) => { let s = fields.get(el); if (!s) fields.set(el, (s = { returns: 0, deletes: 0, dirty: false })); return s; };
  on(document, "input", (e) => {
    const el = e.composedPath()[0];
    if (!(el instanceof Element) || !el.matches(FIELD) || el.type === "search" || el.type === "range") return;
    const s = stats(el);
    if (!s.dirty) { s.dirty = true; s.returns += 1; }
    if (e.inputType?.startsWith("delete")) s.deletes += 1;
    if (el.isContentEditable || el.tagName === "TEXTAREA") return alive(); // drafting text means rewriting it
    if (!el.closest("form") && !el.required) return alive();
    send("edit", { field: fieldName(el), returns: s.returns, deletes: s.deletes });
  });
  on(document, "focusin", (e) => { if (e.target.matches?.(FIELD)) focused = Date.now(); });
  on(document, "focusout", (e) => { const s = fields.get(e.target); if (s) s.dirty = false; });

  // ---------- mouse and scroll ----------
  // Counts changes of direction in one burst, ignoring anything smaller than minTravel.
  function turns(type, minTravel, gap, live) {
    let start = null, far = 0, dir = 0, n = 0, quiet = 0, told = false;
    const end = () => { if (n >= 1) send(type, { n, done: true }); start = null; dir = n = 0; told = false; };
    return (p) => {
      clearTimeout(quiet); quiet = setTimeout(end, gap);
      if (start === null) { start = far = p; return; }
      const travel = minTravel();
      if (!dir) { if (Math.abs(p - start) >= travel) { dir = Math.sign(p - start); far = p; } }
      else if ((p - far) * dir > 0) far = p;
      else if (Math.abs(p - far) >= travel) { n += 1; dir = -dir; far = p; }
      if (n >= live && !told) { told = true; send(type, { n, done: false }); }
    };
  }
  const shake = turns("shake", () => 60, 350, 6);
  const hunt = turns("hunt", () => innerHeight * 0.5, 2500, 4);
  on(document, "mousemove", (e) => { if (!e.buttons) shake(e.clientX); alive(); });
  let lastScroll = scrollY, wheeled = 0;
  for (const type of ["wheel", "touchmove"]) on(document, type, () => { wheeled = Date.now(); });
  on(window, "scroll", () => {
    if (Math.abs(scrollY - lastScroll) > 40 && Date.now() - wheeled > 1000) scrolled = Date.now(); // the page moved itself
    lastScroll = scrollY; hunt(scrollY); alive();
  });
  on(document, "keydown", (e) => {
    touched = Date.now();
    if (e.key === "Enter" && e.target.matches?.("input")) lastTry = { t: Date.now(), name: "Enter" };
    alive();
  });
  on(document.documentElement, "mouseleave", (e) => { if (e.target === document.documentElement && e.clientY <= 0) send("exit"); });

  let lastAlive = 0;
  function alive() { const t = Date.now(); if (t - lastAlive > 2000) { lastAlive = t; send("alive"); } }
  on(document, "visibilitychange", () => { if (document.hidden) left = Date.now(); send(document.hidden ? "hidden" : "visible"); });
  on(window, "blur", () => { left = Date.now(); });
  on(window, "pagehide", () => { if (set) return flush(); send("gone"); navigator.sendBeacon(server + "/collect", pack()); });
  on(window, "pageshow", (e) => { if (e.persisted) page(); });

  window.misclick.stop = stop;
  page();
  }
})();
