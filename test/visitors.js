// Sends simulated visitors to the practice websites and checks what Misclick noticed.
// Each visitor is told to struggle or not, so we know the right answer.
//   npm i playwright && npx playwright install chromium && node test/visitors.js
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const fs = require("fs"), path = require("path");
const { Engine, level } = require("../public/engine.js");
const BASE = process.env.BASE || "http://localhost:4000", N = +process.env.N || 48, AT_ONCE = +process.env.AT_ONCE || 6;
let seed = +process.env.SEED || 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a, b) => a + rnd() * (b - a), int = (a, b) => Math.floor(between(a, b + 1)), pick = (a) => a[int(0, a.length - 1)];
const S = (a, b = a) => new Promise((r) => setTimeout(r, between(a, b)));

async function press(p, sel, n = 1, gap = [150, 700]) {
  const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded();
  let b = await l.boundingBox(), was; // people wait for the page to stop moving before they click
  do { was = b; await S(250); b = await l.boundingBox(); } while (Math.abs(b.y - was.y) > 1); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  for (let i = 0; i < n; i++) { await p.mouse.click(b.x + b.width / 2 + between(-3, 3), b.y + b.height / 2 + between(-3, 3)); await S(...gap); }
}
const read = async (p) => { for (let i = 0, n = int(2, 4); i < n; i++) { await p.mouse.move(between(100, 900), between(100, 600), { steps: 5 }); await p.mouse.wheel(0, between(150, 500)); await S(900, 2600); } };
const lookFor = async (p) => { for (let i = 0, n = int(4, 8); i < n; i++) { await p.mouse.wheel(0, i % 2 ? -between(700, 1400) : between(700, 1400)); await S(300, 900); } };
const top = (p) => p.evaluate(() => scrollTo(0, 0));

// [site, page, struggles?, what they do]
const PLANS = [
  ["shop", "", true, async (p) => { await read(p); await press(p, "text=Add to cart", int(2, 5)); await press(p, "text=View options", int(1, 3)); await S(500, 2500); }],
  ["shop", "", true, async (p) => { await lookFor(p); await press(p, "text=Add to cart", int(1, 3), [300, 1500]); await S(500, 2000); }],
  ["product", "", true, async (p) => { await read(p); await top(p); await press(p, "button:has-text('Add to cart') >> nth=0", int(2, 6), [120, 900]); await S(500, 3000); }],
  ["blog", "contact.html", true, async (p) => { await p.fill("#name", "Test person"); await p.click("#email"); await p.keyboard.type("me@", { delay: 60 }); await press(p, "#submitButton", int(2, 4), [500, 1500]); await p.fill("#email", "me@example.com"); await press(p, "#submitButton", int(1, 3), [500, 1500]); }],
  ["blog", "index.html", true, async (p) => { for (let i = 0; i < int(2, 3); i++) { await p.click("nav >> text=About"); await S(700, 1800); await p.click("nav >> text=Contact"); await S(700, 1800); } await lookFor(p); }],
  ["shop", "", false, async (p) => { await read(p); await top(p); await press(p, "#navbarDropdown", 2, [500, 1200]); await read(p); }],
  ["product", "", false, async (p) => { await read(p); await top(p); await p.fill("#inputQuantity", "2"); await read(p); }],
  ["blog", "index.html", false, async (p) => { await read(p); await top(p); await p.click("nav >> text=About"); await read(p); await top(p); await p.click("nav >> text=Contact"); await S(1500, 4000); }],
  ["blog", "post.html", false, async (p) => { await read(p); await read(p); await p.locator("p").nth(3).click({ clickCount: 3 }); await S(1000, 2500); }],
  ["todo", "", false, async (p) => { for (const t of ["milk", "eggs", "bread"]) { await p.click(".new-todo"); await p.keyboard.type(t, { delay: 45 }); await p.keyboard.press("Enter"); await S(200, 700); }
    await press(p, ".toggle >> nth=0", 1); await press(p, ".toggle-all, [for=toggle-all]", 3, [150, 350]); for (const f of ["Completed", "Active", "All"]) { await p.click(`.filters >> text=${f}`); await S(300, 1200); } }],
];

(async () => {
  const browser = await chromium.launch(), jobs = Array.from({ length: N }, (_, i) => PLANS[i % PLANS.length]).sort(() => rnd() - 0.5), results = [];
  const V = path.join(__dirname, "../../vendor"); // offline copies of Bootstrap, used only if present
  async function visit([site, page, struggles, act], i) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } }), p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    if (fs.existsSync(V)) await ctx.route(/^https:/, (r) => {
      const m = r.request().url().match(/npm\/(bootstrap|bootstrap-icons)@[^/]+\/(.+)$/), f = m && path.join(V, m[1], m[2].split("?")[0]);
      return f && fs.existsSync(f) ? r.fulfill({ path: f }) : r.abort();
    });
    let error = "";
    try { await p.goto(`${BASE}/sites/${site}/${page}`); await S(600, 1500); await act(p); await S(1200); } catch (e) { error = e.message.split("\n")[0]; }
    const id = await p.evaluate(() => sessionStorage.misclick).catch(() => "");
    await p.goto("about:blank"); await ctx.close();
    results.push({ i, site, page, struggles, id, error });
  }
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async (_, k) => { await S(k * 900); while (next < jobs.length) { const i = next++; await visit(jobs[i], i); await S(200, 1500); } }));
  await browser.close(); await S(800);

  // Score everyone the way the dashboard does, and compare with a simple "3 fast clicks" rule.
  const batches = fs.readFileSync(process.env.DATA || path.join(__dirname, "../data.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const shared = {}, seen = new Map();
  for (const b of batches) {
    const s = seen.get(b.visitor) || { e: new Engine((shared[b.site] ||= { norms: {}, trust: {} })), clicks: [], simple: false };
    seen.set(b.visitor, s);
    for (const e of b.events) { s.e.handle(e); if (e.type === "click") { s.clicks = [...s.clicks.filter((c) => c.key === e.key && e.t - c.t < 1500), e]; if (s.clicks.length >= 3) s.simple = true; } }
  }
  const table = { Misclick: [0, 0, 0, 0], "3 fast clicks": [0, 0, 0, 0] }; // caught, false alarm, missed, correctly quiet
  for (const r of results) {
    const s = seen.get(r.id);
    if (!s || r.error) { console.log("skipped", r.site, r.page, r.error || "no events"); continue; }
    r.peak = Math.round(Math.max(...s.e.visits.map((v) => v.peak))); r.why = s.e.visits.flatMap((v) => v.reasons.map((x) => x.text));
    for (const [name, said] of [["Misclick", r.peak >= level.unsure], ["3 fast clicks", s.simple]]) table[name][said ? (r.struggles ? 0 : 1) : r.struggles ? 2 : 3]++;
    if ((r.peak >= level.unsure) !== r.struggles) console.log(r.struggles ? "MISSED " : "FALSE  ", r.site, r.page, r.peak, r.why);
  }
  for (const [name, [a, b, c, d]] of Object.entries(table)) console.log(`${name.padEnd(14)} caught ${a} of ${a + c} strugglers, ${b} false alarms among ${b + d} others`);
})();
