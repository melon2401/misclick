const { Engine, level, useRules } = MisclickEngine;
const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const replay = window.MISCLICK_REPLAY; // set only in the recorded demo file
const GONE = 5000, SILENT = 20000;  // how long before someone counts as having left

let clock = () => Date.now();
const people = new Map(), sites = new Map(); // sites: name -> { norms, trust, count }
let chosen = "", model = null; // model: from train.js, if there is one

// Right/Wrong answers live in this browser.
const store = {
  get(k) { try { return JSON.parse(localStorage["misclick:" + k] || "{}"); } catch { return {}; } },
  set(k, v) { try { localStorage["misclick:" + k] = JSON.stringify(v); } catch {} },
};
const answers = replay ? {} : store.get("answers"), trust = replay ? {} : store.get("trust");

// ---------- events in ----------
function siteOf(name) {
  if (!sites.has(name)) {
    sites.set(name, { norms: {}, trust: (trust[name] ||= {}), model });
    $("site").append(new Option(name, name));
  }
  return sites.get(name);
}
function take(batches) {
  for (const b of batches) {
    const id = b.site + "/" + b.visitor, site = siteOf(b.site);
    let p = people.get(id);
    if (!p) people.set(id, (p = { id, visitor: b.visitor, site: b.site, n: people.size + 1, engine: new Engine(site), seen: 0, gone: 0, helped: false }));
    for (const e of b.events) {
      if ((p.over || p.gone) && e.type !== "page" && e.t >= p.gone) continue; // leftovers after leaving
      p.engine.handle(e);
      p.seen = Math.max(p.seen, e.t);
      p.gone = e.type === "gone" || e.type === "label" ? e.t : e.type === "page" ? 0 : p.gone;
      if (e.type === "helped") p.helped = true;
      if (e.type !== "gone" && e.type !== "label") p.over = false;
    }
  }
}
function settle(now) {
  for (const p of people.values()) {
    if (p.over) continue;
    if ((p.gone && now - p.gone > GONE) || now - p.seen > SILENT) {
      p.over = true; p.end = p.gone || p.seen;
      p.engine.decay(p.end); p.engine.measure(p.end); // as they left, not after the silence that followed
      p.unhappy = p.engine.risk >= level.unsure;
      if (p.engine.visit) p.engine.visit.end = p.end;
    } else if (!p.gone) p.engine.tick(now);
  }
}

// ---------- what to fix ----------
const PROBLEM = {
  click: (f, page) => f.name === "a blank area" || f.name === "this spot" ? [`People click empty space on ${page}`, "Something there may look like a button."] : [f.off ? `“${f.name}” is switched off` : `“${f.name}” does nothing`, f.off ? "People still try to press it. Say what’s missing before it works." : "Give it a working link or action, or make it look less like a button."],
  failed: (f) => [`“${f.name}” keeps failing`, "Say exactly which field is wrong and how to fix it."],
  backForth: (f) => [`People bounce between “${f.name}”`, "Something they need is on the other page. Show it on both."],
  rewrite: (f) => [`“${f.name}” is hard to fill in`, "Show an example, or accept more formats."],
  shake: (f, page) => [`People get lost on ${page}`, "Check for slow loading or an unclear next step."],
  hunt: (f, page) => [`People can’t find something on ${page}`, "Try a clearer menu, headings or search."],
  stall: (f, page) => [`People stop partway through a form on ${page}`, "Ask for less, or explain why you need it."],
};
function problems() {
  const found = new Map();
  for (const p of people.values()) {
    if (chosen && p.site !== chosen) continue;
    for (const v of p.engine.visits) for (const r of v.reasons) {
      const kind = r.rule.endsWith("Click") ? "click" : r.rule;
      if (!PROBLEM[kind] || answers[p.id + ":" + r.id] === "wrong") continue;
      const key = [p.site, kind === "backForth" ? "" : v.url, kind, r.facts.name || ""].join("|");
      let x = found.get(key);
      if (!x) { const [title, tip] = PROBLEM[kind](r.facts, v.title); found.set(key, (x = { title, tip, page: v.title, site: p.site, who: new Set(), left: new Set() })); }
      x.who.add(p.id);
      if (p.over && v === p.engine.visit && p.end - r.t < 60000) x.left.add(p.id);
    }
  }
  return [...found.values()].sort((a, b) => b.left.size * 2 + b.who.size - a.left.size * 2 - a.who.size).slice(0, 7);
}

// ---------- drawing ----------
const NS = "http://www.w3.org/2000/svg";
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
const people1 = (n) => (n === 1 ? "1 visitor" : `${n} visitors`);
function since(ms) { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} sec` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} hr`; }

const MOOD = { fine: "Doing fine", unsure: "Struggling", stuck: "Stuck", leaving: "About to leave" };
const rows = new Map();
function person(p) {
  const r = { box: el("article", "", "person"), path: el("div", "", "path"), stops: new Map(), open: false, writing: false };
  const who = el("div", "", "who"); r.mood = el("span"); r.for = el("span");
  who.append(el("b", "Visitor " + p.n), r.mood, el("br"), r.for);
  r.box.title = p.site;
  const why = el("div", "", "why"); r.why = el("p"); r.acts = el("div", "", "acts"); why.append(r.why, r.acts);
  r.more = el("button"); r.more.onclick = () => { r.open = !r.open; r.made = ""; render(); };
  r.offer = el("button", "Offer help", "solid"); r.offer.onclick = () => { r.writing = !r.writing; form(); };
  r.acts.append(r.offer, r.more);
  r.all = el("ul", "", "all"); r.help = el("form", "", "help");
  const text = el("input"); text.value = "Having trouble on this page? We’re here to help."; text.setAttribute("aria-label", "Message to this visitor"); text.maxLength = 300;
  r.help.append(text, el("button", "Send", "solid"));
  const form = () => { r.help.hidden = !r.writing; r.help.style.display = r.writing ? "" : "none"; if (r.writing) text.focus(); };
  r.help.onsubmit = async (e) => {
    e.preventDefault();
    const ok = await fetch("/help", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: p.visitor, say: text.value }) }).then((x) => x.ok, () => false);
    if (ok) { p.sent = true; r.writing = false; form(); render(); } else text.setCustomValidity("Couldn’t send. Is the server still running?"), text.reportValidity(), text.setCustomValidity("");
  };
  form();
  r.box.append(who, r.path, why, r.help, r.all);
  rows.set(p.id, r);
  return r;
}
function stop(r, v) {
  const box = el("div", "", "stop"), svg = document.createElementNS(NS, "svg"), name = el("p");
  svg.setAttribute("aria-hidden", "true");
  const path = (c) => { const p = document.createElementNS(NS, "path"); if (c) p.setAttribute("class", c); svg.append(p); return p; };
  const s = { box, name, calm: path(), tail: path(), hot: path("hot"), dot: document.createElementNS(NS, "circle"), seed: r.stops.size + (rows.size % 97) * 13 + 1 };
  s.dot.setAttribute("r", 7); s.dot.setAttribute("class", "dot"); svg.append(s.dot);
  box.append(svg, name);
  r.stops.set(v.id, s);
  return s;
}

function show(p, now) {
  const r = rows.get(p.id) || person(p), E = p.engine, state = p.over ? (p.unhappy ? "stuck" : "fine") : E.state(now);
  r.box.classList.toggle("trouble", state !== "fine");
  put(r.mood, p.over ? (p.unhappy ? "Left while stuck" : "Left") : MOOD[state]);
  put(r.for, p.over ? since(now - p.end) + " ago" : since(now - (E.visits[0]?.start || now)) + " here");
  const fits = Math.max(1, Math.floor((r.path.clientWidth || 640) / 128)), recent = E.visits.slice(-fits);
  const wanted = recent.map((v) => {
    const s = r.stops.get(v.id) || stop(r, v);
    put(s.name, (v.back ? "Back to " : "") + v.title); s.name.title = v.title;
    return s.box;
  });
  if (wanted.length !== r.path.children.length || wanted.some((b, i) => r.path.children[i] !== b)) r.path.replaceChildren(...wanted);
  r.shown = recent;
  const all = E.visits.flatMap((v) => v.reasons.map((x) => ({ x, v }))), worst = all.reduce((a, b) => (!a || b.x.t >= a.x.t ? b : a), null);
  put(r.why, worst ? worst.x.text : "");
  r.more.hidden = !all.length; put(r.more, r.open ? "Hide" : all.length > 1 ? `See all ${all.length}` : "Check it");
  r.offer.hidden = !!replay || p.over || state === "fine" && !p.sent; r.offer.disabled = !!p.sent;
  put(r.offer, p.helped ? "Message seen" : p.sent ? "Message sent" : "Offer help");
  const made = r.open + all.map(({ x }) => x.id + x.text + (answers[p.id + ":" + x.id] || "")).join("|");
  if (made !== r.made) { r.made = made; r.all.replaceChildren(...(r.open ? all.map(({ x, v }) => reason(p, x, v)) : [])); r.all.style.display = r.open ? "" : "none"; }
  return r.box;
}
function reason(p, x, v) {
  const li = el("li"), id = p.id + ":" + x.id;
  li.append(el("span", `${x.text}, on ${v.title}`));
  for (const [a, label] of [["right", "Right"], ["wrong", "Wrong"]]) {
    const b = el("button", label); b.setAttribute("aria-pressed", answers[id] === a); b.setAttribute("aria-label", `${label}: ${x.text}`);
    b.onclick = () => { if (!p.engine.answer(x.id, a)) return; answers[id] = a; if (!replay) { store.set("answers", answers); store.set("trust", trust); } render(); };
    li.append(b);
  }
  return li;
}
function fill(box, wanted) {
  wanted.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  while (box.children.length > wanted.length) box.lastChild.remove();
}

function render() {
  const now = clock();
  settle(now);
  const mine = [...people.values()].filter((p) => (!chosen || p.site === chosen) && p.engine.visits.length);
  const here = mine.filter((p) => !p.over), left = mine.filter((p) => p.over).sort((a, b) => b.end - a.end);
  const bad = here.filter((p) => p.engine.state(now) !== "fine").length, lost = left.filter((p) => p.unhappy).length;
  put($("headline"), !mine.length ? "Waiting for visitors"
    : `${here.length ? people1(here.length) + " here now" : "Nobody here right now"}${bad ? `, ${bad} struggling` : ""}${lost ? `. ${lost} left while stuck.` : ""}`);
  // Anyone struggling goes on top. Otherwise rows keep their order, so nothing jumps around.
  const top = here.slice().sort((a, b) => b.engine.risk - a.engine.risk).slice(0, 15), keep = new Set(top);
  if (top.length) $("now").querySelector(".empty")?.remove();
  const struggling = (p) => p.engine.state(now) !== "fine";
  const nowRows = here.filter((p) => keep.has(p)).reverse().sort((a, b) => struggling(b) - struggling(a)).map((p) => show(p, now));
  fill($("left"), left.slice(0, 12).map((p) => show(p, now)));
  fill($("now"), nowRows.length ? nowRows : [empty(mine.length)]);
  $("leftTitle").hidden = !left.length;
  const fixes = problems(), mark = JSON.stringify(fixes.map((f) => [f.title, f.who.size, f.left.size, f.page]));
  if (mark !== render.mark) {
    render.mark = mark;
    $("fixes").replaceChildren(...fixes.map((f) => {
      const li = el("li");
      li.append(el("b", f.title), el("p", `${people1(f.who.size)}${f.left.size ? `, ${f.left.size} left soon after` : ""}. ${f.page}${chosen ? "" : ` (${f.site})`}`), el("p", f.tip));
      return li;
    }));
    $("nofix").hidden = !!fixes.length;
  }
}
let blank;
function empty(hadPeople) {
  if (!blank) {
    blank = el("p", "", "empty");
    if (replay) blank.textContent = "Nobody is on the site right now.";
    else { blank.append("Open one of the practice websites in another window and click around: "); ["shop", "product", "blog", "todo"].forEach((s, i) => { const a = el("a", s); a.href = `/sites/${s}/`; a.target = "_blank"; blank.append(i ? ", " : "", a); }); blank.append("."); }
  }
  return blank;
}

// The lines, about 25 times a second.
let last = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (t - last < 40) return;
  last = t;
  for (const [id, r] of rows) {
    if (!r.box.isConnected || !r.shown) continue;
    const p = people.get(id);
    for (const v of r.shown) {
      const s = r.stops.get(v.id), live = !v.end, width = 128;
      s.peak = still || !live ? v.peak : (s.peak ?? 0) + (v.peak - (s.peak ?? 0)) * 0.1;
      const mark = `${live}${Math.round(s.peak * 2)}`;
      if (mark !== s.mark) {
        s.mark = mark;
        s.shape = MisclickScribble.draw({ seed: s.seed, peak: s.peak, width, hotFrom: level.unsure, live });
        s.calm.setAttribute("d", s.shape.calm); s.hot.setAttribute("d", s.shape.hot); s.tail.setAttribute("d", p.over && v === p.engine.visit ? "" : s.shape.tail);
        s.dot.style.display = live ? "" : "none";
      }
      if (live) {
        const w = still ? 0 : 0.7 + p.engine.risk / 24;
        s.dot.setAttribute("cx", s.shape.end[0] + Math.sin(t / 210 + s.seed) * w);
        s.dot.setAttribute("cy", s.shape.end[1] + Math.cos(t / 170 + s.seed) * w);
      }
    }
  }
}

$("site").onchange = (e) => { chosen = e.target.value; render(); };

// ---------- start ----------
if (replay) {
  const batches = replay.batches, first = batches[0].at, end = batches[batches.length - 1].at + 9000;
  let from, next;
  const again = el("button", "Play again");
  const begin = () => { people.clear(); rows.clear(); sites.clear(); $("site").length = 1; $("site").value = chosen = ""; next = 0; from = performance.now() - replay.skip; again.hidden = true; $("now").replaceChildren(); $("left").replaceChildren(); };
  again.onclick = () => { begin(); step(); };
  $("note").append(el("span", "Recording of simulated visitors"), again);
  clock = () => Math.min(first + performance.now() - from, end);
  const step = () => {
    const now = clock();
    while (next < batches.length && batches[next].at <= now) { settle(batches[next].at); take([batches[next++]]); }
    render();
    if (now >= end) again.hidden = false;
  };
  begin(); step(); setInterval(step, 300);
} else {
  let fresh = true, live;
  const start = () => { live = new EventSource("/live"); connect(); };
  $("out").onclick = async () => { await fetch("/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); location.href = "/login"; };
  fetch("/settings").then((r) => r.json()).then((s) => { useRules(s.rules); model = s.model; start(); });
  function connect() {
  live.onmessage = (m) => {
    const batches = JSON.parse(m.data);
    if (fresh) { people.clear(); rows.clear(); sites.clear(); $("site").length = 1; $("now").replaceChildren(); $("left").replaceChildren(); fresh = false;
      for (const b of batches) { settle(b.at); take([b]); } $("site").value = chosen; }
    else take(batches);
    render();
  };
  live.onopen = () => { fresh = true; put($("note"), ""); };
  live.onerror = () => put($("note"), "Lost contact with the server. Trying again.");
  setInterval(render, 1000);
  }
}
requestAnimationFrame(frame);
