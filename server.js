// Misclick server. No dependencies: node server.js, then open http://localhost:4000
const http = require("http"), fs = require("fs"), path = require("path"), login = require("./login.js");
const brain = require("./ai/brain.js"), people = require("./ai/people.js"), runs = require("./ai/run.js"), fixes = require("./ai/fix.js"), compare = require("./ai/compare.js");
const { sessions } = require("./public/sessions.js");
const PORT = process.env.PORT ? +process.env.PORT : 4000, HOST = process.env.HOST || "127.0.0.1";
const DATA = process.env.DATA || path.join(__dirname, "data.jsonl");
const RULES = process.env.RULES || path.join(__dirname, "rules.json"), MODEL = process.env.MODEL || path.join(__dirname, "model.json");
const KEEP = 24 * 3600e3;    // the dashboard loads the last day
const MAX_FILE = 300e6;      // stop saving past 300 MB, in case someone floods it

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };
const EVENTS = new Set("page click problem submit edit shake hunt exit hidden visible alive here gone helped task stuck label".split(" "));
// Everything else in public/ needs the password.
const OPEN = new Set(["misclick.js", "study.js", "tasks.js", "try.html", "try.js", "login.html", "style.css", "icon.png", "sky.png", "fonts/serif.woff2", "fonts/pixel.woff2"]);
const PAGES = { "/": "home.html", "/visitors": "dashboard.html", "/compare": "compare.html", "/try": "try.html", "/login": "login.html", "/rules": "rules.html" };

const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n") : []).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
let history = lines(DATA).filter((b) => Date.now() - b.at < KEEP), size = fs.existsSync(DATA) ? fs.statSync(DATA).size : 0;
const file = fs.createWriteStream(DATA, { flags: "a", mode: 0o600 });
const watchers = new Set(), waiting = new Map(); // waiting: visitor -> message to show

function record(batch) {
  const line = JSON.stringify(batch) + "\n";
  if (size + line.length > MAX_FILE) return;
  size += line.length; file.write(line);
  history.push(batch);
  if (history.length % 500 === 0) history = history.filter((b) => Date.now() - b.at < KEEP);
  for (const w of watchers) w.write(`data: ${JSON.stringify([batch])}\n\n`);
}

function body(req, max = 200000) {
  return new Promise((ok, no) => {
    let s = "";
    req.on("data", (d) => { s += d; if (s.length > max) { no(new Error("too big")); req.destroy(); } });
    req.on("end", () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } });
    req.on("error", no);
  });
}
// Anyone can post to /collect, so only known events and short values get through.
function tidy(b) {
  const at = Date.now(), text = (s) => String(s ?? "").slice(0, 200), shift = Number.isFinite(b.now) ? at - b.now : 0;
  const events = (Array.isArray(b.events) ? b.events : []).slice(0, 300).filter((e) => e && EVENTS.has(e.type) && Number.isFinite(e.t)).map((e) => {
    const o = {};
    for (const [k, v] of Object.entries(e).slice(0, 14)) o[k.slice(0, 20)] = typeof v === "string" ? text(v) : typeof v === "number" || typeof v === "boolean" ? v : null;
    o.t = Math.min(at, Math.round(e.t + shift)); // corrects visitors whose clock is off
    return o;
  });
  return { at, site: text(b.site).slice(0, 60) || "site", visitor: text(b.visitor).slice(0, 40), events };
}
const pace = new Map(); // address -> requests this minute
setInterval(() => pace.clear(), 60e3).unref();
const tooFast = (req) => { const k = login.from(req), n = (pace.get(k) || 0) + 1; pace.set(k, n); return n > 1200; };

function serve(res, root, name, change) {
  const p = path.normalize(path.join(root, name));
  if (!p.startsWith(root + path.sep)) return end(res, 404, "Not found");
  fs.readFile(p, (err, data) => {
    if (err) return end(res, 404, "Not found");
    res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream", "cache-control": "no-cache" });
    res.end(change && p.endsWith(".html") ? change(String(data)) : data);
  });
}
const end = (res, code, text, type = "text/plain") => { res.writeHead(code, { "content-type": type }); res.end(text); };
const json = (res, value, code = 200) => end(res, code, JSON.stringify(value), "application/json");
const go = (res, to) => { res.writeHead(302, { location: to }); res.end(); };
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), post = req.method === "POST";
  let where; try { where = decodeURIComponent(url.pathname); } catch { return end(res, 400, "Bad address"); }
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "same-origin");

  // ---------- open to visitors ----------
  if (where === "/collect") {
    res.setHeader("access-control-allow-origin", "*");
    if (!post) return end(res, 405, "POST only");
    if (tooFast(req)) return json(res, {}, 429);
    try {
      const b = tidy(await body(req));
      if (b.visitor && b.events.length) record(b);
      const say = waiting.get(b.visitor); waiting.delete(b.visitor);
      return json(res, { say });
    } catch { return json(res, {}, 400); }
  }
  // Practice websites: real open-source sites with the script added.
  const m = where.match(/^\/sites\/([\w-]+)(\/.*)?$/);
  if (m) {
    if (!m[2]) return go(res, `/sites/${m[1]}/`);
    const add = `<script src="/study.js"></script><script src="/misclick.js" data-site="${m[1]}" async></script>`;
    return serve(res, path.join(__dirname, "sites"), m[1] + (m[2].endsWith("/") ? m[2] + "index.html" : m[2]), (html) => html.replace(/<\/head>|<body/i, (tag) => add + tag));
  }

  // A copy of a site with a drafted fix, for the visitors to try. The id can't be guessed.
  if (where.startsWith("/fixed/_lib/")) return serve(res, path.join(__dirname, "sites/_lib"), where.slice(12)); // shared by the practice sites
  const f = where.match(/^\/fixed\/([0-9a-f]{8})(\/.*)$/);
  if (f) return serve(res, path.join(fixes.WORK, f[1], "b"), f[2].endsWith("/") ? f[2] + "index.html" : f[2]);

  // ---------- signing in ----------
  // Asking for JSON stops other websites from posting here through your browser.
  if (post && !/^application\/json/.test(req.headers["content-type"] || "")) return end(res, 415, "JSON only");
  if (where === "/login/state") return json(res, { ready: login.ready(), local: login.isLocal(req) });
  if (post && (where === "/setup" || where === "/login")) {
    let password; try { password = String((await body(req, 2000)).password || ""); } catch { return json(res, {}, 400); }
    if (where === "/setup") {
      if (login.ready() || !login.isLocal(req)) return json(res, { error: "Not allowed" }, 403);
      if (password.length < 10) return json(res, { error: "Use at least 10 characters." }, 400);
      login.setup(password);
    } else {
      if (!login.ready()) return json(res, { error: "No password has been chosen yet." }, 403);
      const r = login.check(req, password);
      if (r !== "ok") return json(res, { error: r === "wait" ? "Too many tries. Wait 10 minutes." : "That’s not the right password." }, r === "wait" ? 429 : 401);
    }
    res.setHeader("set-cookie", login.cookie(req));
    return json(res, {});
  }
  const name = PAGES[where] || where.slice(1);
  if (OPEN.has(name)) return serve(res, path.join(__dirname, "public"), name);

  // ---------- needs the password ----------
  if (!login.signedIn(req)) return PAGES[where] ? go(res, "/login") : end(res, 401, "Please sign in");
  if (post && where === "/logout") { res.setHeader("set-cookie", "misclick=; Path=/; HttpOnly; Max-Age=0"); return json(res, {}); }
  if (where === "/live") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(`data: ${JSON.stringify(history)}\n\n`);
    watchers.add(res); req.on("close", () => watchers.delete(res));
    return;
  }
  if (post && where === "/help") {
    try { const { visitor, say } = await body(req); waiting.set(String(visitor), String(say).slice(0, 300)); return json(res, {}); } catch { return json(res, {}, 400); }
  }
  if (where === "/settings") {
    if (!post) return json(res, { rules: read(RULES), model: read(MODEL) });
    try {
      const { points = {}, unsure, why } = await body(req), clean = {};
      for (const [k, v] of Object.entries(points).slice(0, 20)) if (/^\w{1,20}$/.test(k) && Number.isFinite(v)) clean[k] = Math.max(0, Math.min(100, v));
      fs.writeFileSync(RULES, JSON.stringify({ points: clean, unsure: Math.max(5, Math.min(95, +unsure || 30)), why: String(why || "").slice(0, 4000) }, null, 2));
      return json(res, {});
    } catch { return json(res, {}, 400); }
  }
  if (where === "/study-data") { // finished tasks only: real ones, and the simulated sample
    const finished = (all) => { const done = new Set(all.filter((b) => b.events.some((e) => e.type === "label")).map((b) => b.visitor)); return all.filter((b) => done.has(b.visitor)); };
    return json(res, { real: finished(lines(DATA)), sample: finished(lines(path.join(__dirname, "test/sample.jsonl"))) });
  }

  // ---------- AI visitors ----------
  const local = login.isLocal(req), origin = `http://localhost:${server.address().port}`;
  const tryIt = async (fn) => { try { return json(res, (await fn()) ?? {}); } catch (e) { return json(res, { error: e.message }, 400); } };
  // Long jobs answer line by line, so the page can say what's happening.
  const slowly = async (fn) => {
    res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-cache" });
    const say = (o) => res.write(JSON.stringify(o) + "\n");
    try { say({ fix: await fn((text, retest) => say({ text, retest })) }); } catch (e) { say({ error: e.message }); }
    res.end();
  };
  if (where === "/ai") { const s = await brain.status(); return json(res, { brain: { kind: s.kind, name: s.name, sees: s.sees }, people: people.map(({ id, name, about }) => ({ id, name, about })), local }); }
  if (where === "/runs") return post ? tryIt(async () => { const b = await body(req); if (b.folder && !local) throw new Error("You can only use a folder on the computer Misclick runs on."); return { id: (await runs.start({ url: String(b.url || ""), goal: b.goal, who: b.who, permission: b.permission === true, folder: String(b.folder || "") })).run.id }; }) : json(res, runs.list());
  const r = where.match(/^\/runs\/([a-z0-9]{8})(?:\/([\w-]+)(?:\/([\w.-]+))?)?$/);
  if (r) {
    const run = runs.load(r[1]), live = runs.active.get(r[1]); if (!run) return end(res, 404, "Not found");
    if (!r[2]) return json(res, run);
    if (r[2] === "shot") return serve(res, path.join(runs.DIR, r[1]), /^[\w-]+\.jpg$/.test(r[3] || "") ? r[3] : "none");
    if (r[2] === "live") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const say = (m) => res.write(`data: ${JSON.stringify(m)}\n\n`); say({ run });
      if (live) { live.bus.on("news", say); req.on("close", () => live.bus.off("news", say)); } return;
    }
    if (r[2] === "patch") return serve(res, path.join(fixes.WORK, String(run.fixes.find((x) => x.id === r[3])?.id || "none")), "fix.patch");
    if (!post) return end(res, 405, "POST only");
    if (r[2] === "stop") { live?.stop(); return json(res, {}); }
    if (!local) return json(res, { error: "Fixes can only be made on the computer Misclick runs on." }, 403);
    let b; try { b = await body(req); } catch { return json(res, {}, 400); }
    if (r[2] === "fix") return slowly((say) => fixes.draft(run, String(b.key), say));
    if (r[2] === "check") return slowly((say) => fixes.check(run, String(b.fix), origin, say));
    if (r[2] === "pull") return slowly((say) => { say("Opening a draft pull request"); return fixes.pull(run, String(b.fix)); });
  }
  if (where === "/compare-data") return json(res, { ...compare.results(sessions(lines(DATA)).filter((s) => !s.sim)), brain: await brain.status().then((s) => s.name || "") });
  if (post && where === "/compare-run") return tryIt(async () => { const b = await body(req); if (b.stop) return compare.stop(); if ((await brain.status()).kind === "none") throw new Error("No AI model is set up yet."); await compare.begin(origin, (b.who || []).slice(0, 3)); });
  serve(res, path.join(__dirname, "public"), name);
});
server.listen(PORT, HOST, () => console.log(`Misclick is running. Open http://localhost:${server.address().port}`));
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Something is already running on port ${PORT}. Close it first, or use PORT=4001 node server.js` : e.message); process.exit(1); });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => Promise.resolve(runs.close()).finally(() => process.exit(0)));
module.exports = server;
