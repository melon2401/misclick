// Sends a group of AI visitors to a site, keeps what happened, and works out where people get stuck.
const fs = require("fs"), path = require("path"), { EventEmitter } = require("events"), crypto = require("crypto");
const { visit } = require("./visit.js"), { status } = require("./brain.js"), PEOPLE = require("./people.js");
const DIR = process.env.RUNS || path.join(__dirname, "../runs"), SITES = path.join(__dirname, "../sites");
const active = new Map(); // id -> { run, bus, stop }
const okId = (id) => /^[a-z0-9]{8}$/.test(id);

let shared = null;
async function openBrowser() {
  if (shared?.isConnected()) return shared;
  let pw; try { pw = require(process.env.PLAYWRIGHT || "playwright"); } catch { throw new Error("The visitors need a browser. Run: npm run setup"); }
  try { shared = await pw.chromium.launch({ headless: process.env.SHOW_BROWSER !== "1" }); }
  catch (e) { throw new Error(/Executable doesn't exist/.test(e.message) ? "The visitors need a browser. Run: npm run setup" : e.message.split("\n")[0]); }
  return shared;
}

// Is this a site the person runs themselves? Practice sites and localhost are. Others need permission.
const isLocal = (u) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
function folderFor(url, given) { // where the site's code is, if we know
  const u = new URL(url), m = isLocal(u) && u.pathname.match(/^\/sites\/([\w-]+)\//);
  if (m && fs.existsSync(path.join(SITES, m[1]))) return path.join(SITES, m[1]);
  if (!given) return "";
  const p = path.resolve(given.replace(/^~(?=\/|$)/, require("os").homedir()));
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error("There's no folder at that path.");
  if (p === require("os").homedir() || p === path.parse(p).root) throw new Error("Pick the site's own folder, not your whole computer.");
  return p;
}
async function allowed(u) { // respects robots.txt, as a polite visitor should
  if (isLocal(u)) return true;
  try {
    const r = await fetch(new URL("/robots.txt", u), { signal: AbortSignal.timeout(6000) }); if (!r.ok) return true;
    let mine = false; const rules = [];
    for (const l of (await r.text()).split("\n")) { const [k, ...v] = l.split("#")[0].split(":"), key = k.trim().toLowerCase(), val = v.join(":").trim(); if (key === "user-agent") mine = val === "*"; else if (mine && val && /^(dis)?allow$/.test(key)) rules.push([key, val]); }
    const hit = rules.filter(([, v]) => u.pathname.startsWith(v.replace(/\*.*$/, ""))).sort((a, b) => b[1].length - a[1].length)[0];
    return !hit || hit[0] === "allow";
  } catch { return true; }
}

async function start({ url, goal, who, permission, folder, study, note, parent }) {
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(url) && !/^https?:\/\//i.test(url)) throw new Error("That doesn't look like a web address.");
  let u; try { u = new URL(/^https?:\/\//i.test(url) ? url : (/^(localhost|127\.)/.test(url) ? "http://" : "https://") + url); } catch { throw new Error("That doesn't look like a web address."); }
  if (!/^https?:$/.test(u.protocol) || u.username) throw new Error("That doesn't look like a web address.");
  goal = String(goal || "").trim().slice(0, 300); if (goal.length < 5) throw new Error("Say what the visitors should try to do.");
  if (!isLocal(u) && !permission) throw new Error("Tick the box to confirm this is your site or you have permission to test it.");
  if (!(await allowed(u))) throw new Error("This site's robots.txt asks automated visitors to stay out, so Misclick won't go in.");
  const people = PEOPLE.filter((p) => (who || []).includes(p.id)).slice(0, 8); if (!people.length) throw new Error("Pick at least one visitor.");
  const brain = await status(); if (brain.kind === "none") throw new Error("No AI model is set up yet. Add a key to the .env file, or start Ollama.");
  if (!study && !parent && [...active.values()].some((a) => !a.run.over && !a.run.study)) throw new Error("A test is already running. Wait for it, or stop it.");
  const browser = await openBrowser(), id = crypto.randomBytes(5).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x").padEnd(8, "0").slice(0, 8), dir = path.join(DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  const run = { id, url: u.href, goal, own: isLocal(u), folder: study ? "" : folderFor(u.href, folder), brain: brain.name, at: Date.now(), over: 0, cost: 0, note: note || "", study: study || null, parent: parent || null,
    visitors: people.map((p) => ({ id: p.id, name: p.name, about: p.about, state: "waiting", steps: [], outcome: "", stuck: "", reasons: [] })), issues: [], fixes: [] };
  const bus = new EventEmitter(); bus.setMaxListeners(50); let halt = false;
  active.set(id, { run, bus, stop: () => { halt = true; } });
  const save = () => fs.writeFileSync(path.join(dir, "run.json"), JSON.stringify(run)), tell = (m) => bus.emit("news", m);
  save();
  const finished = (async () => {
    const todo = people.map((p, i) => [p, run.visitors[i]]);
    await Promise.all(Array.from({ length: Math.min(+process.env.AT_ONCE_AI || 3, todo.length) }, async () => {
      for (let job; (job = todo.shift()); ) {
        const [p, v] = job; if (halt) { v.state = "done"; v.outcome = "stopped"; continue; }
        v.state = "here"; tell({ visitor: v.id, state: "here" });
        const r = await visit({ browser, url: u.href, goal, who: p, own: run.own, site: u.hostname, id: p.id, shots: dir, sees: brain.sees, study, stopped: () => halt, onStep: (s) => { v.steps[s.i] = s; tell({ visitor: v.id, step: s }); } });
        Object.assign(v, { state: "done", outcome: r.outcome, stuck: r.stuck, tired: !!r.tired, early: !!r.early, missing: r.missing || "", proof: r.proof || "", error: r.error || "", reasons: r.reasons }); run.cost += r.cost;
        run.issues = issues(run); save(); tell({ visitor: v.id, state: "done", outcome: v.outcome, stuck: v.stuck, tired: v.tired, early: v.early, missing: v.missing, error: v.error, reasons: v.reasons, issues: run.issues, cost: run.cost });
      }
    }));
    run.over = Date.now(); save(); tell({ over: run.over, issues: run.issues, cost: run.cost });
    setTimeout(() => active.delete(id), 60000).unref();
    return run;
  })();
  return { run, finished };
}

// ---------- where people get stuck ----------
// Trouble is either measured (a click did nothing, an error came up) or felt (the visitor said so).
const short = (u) => { const x = new URL(u); return x.pathname + (/^#\//.test(x.hash) ? x.hash : ""); };
function issues(run) {
  const found = new Map();
  for (const v of run.visitors) {
    if (v.outcome === "error") continue;
    let last = null; // trouble right after a failed click belongs to that click
    v.steps.forEach((s, i) => {
      const bad = ["nothing", "error", "off"].includes(s.result), felt = s.confused >= 6 || s.action === "give_up";
      if (!bad && !felt) return;
      let key;
      if (bad && s.target) { key = `${short(s.url)}|${s.target.name}`; last = { key, i }; }
      else if (last && i - last.i <= 3) key = last.key;
      else { const near = v.steps.slice(Math.max(0, i - 2), i + 1).reverse().find((x) => x.target && x.url === s.url); key = `${short(s.url)}|${near && s.action !== "scroll_down" ? near.target.name : ""}`; }
      const [page, name] = key.split("|"), x = found.get(key) || { key, page: s.page, path: page, name, kinds: {}, who: [], gaveUp: [], quotes: [], worst: 0, html: "", shot: "", at: null };
      found.set(key, x);
      if (!x.who.includes(v.id)) x.who.push(v.id);
      if (s.action === "give_up" && !x.gaveUp.includes(v.id)) x.gaveUp.push(v.id);
      if (bad) x.kinds[s.result] = (x.kinds[s.result] || 0) + 1;
      if (s.target && s.target.name === name) x.html ||= s.target.html;
      if (s.confused >= 4 || s.action === "give_up") x.quotes.push({ who: v.id, say: s.say, confused: s.confused });
      if (s.confused >= x.worst || !x.shot) { x.worst = Math.max(x.worst, s.confused); x.shot = s.shot; x.at = { visitor: v.id, i: s.i }; }
    });
    if (v.early) { // left believing it worked
      const s = v.steps[v.steps.length - 1], key = `${short(s.url)}|:early`, x = found.get(key) || { key, page: s.page, path: short(s.url), name: "", kinds: { early: 0 }, who: [], gaveUp: [], quotes: [], worst: 0, html: "", shot: s.shot, at: { visitor: v.id, i: s.i }, missing: v.missing };
      found.set(key, x); x.kinds.early++; x.who.push(v.id); x.quotes.push({ who: v.id, say: s.say, confused: s.confused });
    }
    if (v.outcome === "gaveup" && v.tired && last) { const x = found.get(last.key); if (!x.gaveUp.includes(v.id)) x.gaveUp.push(v.id); }
  }
  const title = (x) => x.kinds.early ? "They think they’re done, but they aren’t" : x.kinds.off ? `“${x.name}” is switched off` : x.kinds.error ? `“${x.name}” gives an error` : x.kinds.nothing ? `“${x.name}” does nothing` : x.name ? `“${x.name}” is confusing` : `${x.page} is confusing`;
  return [...found.values()].filter((x) => Object.keys(x.kinds).length || x.quotes.length).map((x, i) => {
    const seen = new Set(), quotes = x.quotes.sort((a, b) => b.confused - a.confused).filter((q) => !seen.has(q.who) && seen.add(q.who)).slice(0, 3);
    return { ...x, quotes, title: title(x), measured: ["nothing", "error", "off"].some((k) => x.kinds[k]) };
  }).sort((a, b) => b.gaveUp.length * 3 + b.who.length + b.worst / 10 - (a.gaveUp.length * 3 + a.who.length + a.worst / 10));
}

const load = (id) => { if (!okId(id)) return null; const a = active.get(id); if (a) return a.run; try {
  const run = JSON.parse(fs.readFileSync(path.join(DIR, id, "run.json"), "utf8"));
  if (!run.over) { run.over = run.at; for (const v of run.visitors) if (v.state !== "done") { v.state = "done"; v.outcome = "stopped"; } } // Misclick was closed halfway
  return run;
} catch { return null; } };
const keep = (run) => fs.writeFileSync(path.join(DIR, run.id, "run.json"), JSON.stringify(run));
const list = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR) : []).map(load).filter((r) => r && !r.study && !r.parent).sort((a, b) => b.at - a.at).slice(0, 30)
  .map((r) => ({ id: r.id, url: r.url, goal: r.goal, at: r.at, over: r.over, people: r.visitors.length, stuck: r.visitors.filter((v) => v.early || v.outcome === "gaveup" || v.stuck === "yes").length, issues: r.issues.length }));
module.exports = { start, load, keep, list, active, DIR, folderFor, isLocal, openBrowser, close: () => shared?.close() };
