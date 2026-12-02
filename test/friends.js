// Simulated people taking the friend test, to check the whole path from link to training.
//   npm i playwright && npx playwright install chromium && node test/friends.js
const { chromium } = require(process.env.PLAYWRIGHT || "playwright"), fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:4000", N = +process.env.N || 10, V = path.join(__dirname, "../../vendor");
const R = Math.random, between = (a, b) => a + R() * (b - a), int = (a, b) => Math.floor(between(a, b + 1)), S = (a, b = a) => new Promise((r) => setTimeout(r, between(a, b)));

async function press(p, l) {
  await l.scrollIntoViewIfNeeded(); let b = await l.boundingBox(), was;
  if (b.y > 640) { await p.mouse.move(500, 300); await p.mouse.wheel(0, 260); await S(400); b = await l.boundingBox(); } // out from behind the task bar
  do { was = b; await S(200); b = await l.boundingBox(); } while (Math.abs(b.y - was.y) > 1);
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await p.mouse.click(b.x + b.width * between(0.3, 0.7), b.y + b.height * between(0.3, 0.7));
}
const look = async (p, n) => { for (let i = 0; i < n; i++) { await p.mouse.move(between(100, 900), between(100, 600), { steps: 4 }); await p.mouse.wheel(0, between(150, 450) * (R() < 0.2 ? -1 : 1)); await S(500, 1800); } };
// People differ: some click again quickly, some wander, some just stop and think.
async function annoyed(p, l, who) {
  for (let i = 0, n = int(1, 2 + who.temper * 4); i < n; i++) { await press(p, l); await S(200, 2200 - who.temper * 1500); }
  if (R() < who.wander) for (let i = 0; i < int(3, 7); i++) { await p.mouse.wheel(0, i % 2 ? -900 : 900); await S(300, 700); }
  if (R() < who.patience) await S(3000, 9000);
}
const DO = { // how: works, confusing or broken
  async cart(p, who, how) { await look(p, int(1, 3)); const l = p.locator(".card:has-text('Jelly Keyboard') >> text=Add to cart").first(); await press(p, l); await S(1000); if (how !== "works") await annoyed(p, l, who); },
  async two(p, who, how) {
    await p.fill("#inputQuantity", "2"); const l = p.locator("button:has-text('Add to cart')").first(); await press(p, l); await S(900);
    if (how === "broken") return annoyed(p, l, who);
    if (how === "confusing") { if (R() < 0.6) await annoyed(p, l, who); if (R() < 0.7) { await look(p, 1); await p.selectOption("section select, p select", "Mint"); await S(400, 1200); await press(p, l); await S(900); } }
  },
  async price(p, who, how) { await look(p, how === "works" ? int(2, 5) : int(3, 7)); if (how === "broken") { const l = p.locator("text=See price").first(); await press(p, l); await S(900); await annoyed(p, l, who); } },
  async date(p, who, how) { await look(p, int(2, 4)); if (how === "broken") { const l = p.locator("text=Older Posts"); await press(p, l); await S(900); await annoyed(p, l, who); } if (how === "confusing") { await S(1000, 5000); await press(p, p.locator("text=Details").first()); await S(900); } },
  async message(p, who, how) {
    await S(1500, 3000); await press(p, p.locator("nav >> text=Contact")); await p.waitForSelector("#name");
    if (R() < 0.4) { await press(p, p.locator("#submitButton")); await S(1200); }
    for (const [f, v] of [["name", "Sam"], ["email", "s@example.com"], ["phone", "555 0100"], ["message", "Hello there"]]) { await p.click("#" + f); await p.keyboard.type(v, { delay: 35 }); await S(200, 900); }
    const l = p.locator("#submitButton"); await press(p, l); await S(1300); if (how !== "works") await annoyed(p, l, who);
    if (how === "confusing" && R() < 0.6) { await p.fill("#phone", ""); await p.click("#phone"); await p.keyboard.type("5550100123", { delay: 35 }); await press(p, l); await S(1000); }
  },
  async list(p, who, how) {
    for (const t of ["milk", "eggs", "tea"]) { await p.click(".new-todo"); await p.keyboard.type(t, { delay: 40 }); await p.keyboard.press("Enter"); await S(200, 600); }
    await press(p, p.locator(".toggle").first()); if (how === "confusing") await S(1500, 7000);
    const l = p.locator(".filters a").last(); await press(p, l); await S(900); if (how === "broken") await annoyed(p, l, who);
  },
};
(async () => {
  const b = await chromium.launch(); let done = 0, failed = 0;
  async function person() {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }), p = await ctx.newPage(), who = { temper: R(), wander: R() * 0.7, patience: R() * 0.8 };
    p.setDefaultTimeout(9000); p.on("pageerror", (e) => console.log("page error:", e.message));
    if (fs.existsSync(V)) await ctx.route(/^https:/, (r) => { const m = r.request().url().match(/npm\/(bootstrap|bootstrap-icons)@[^/]+\/(.+)$/), f = m && path.join(V, m[1], m[2].split("?")[0]); return f && fs.existsSync(f) ? r.fulfill({ path: f }) : r.abort(); });
    try {
      await p.goto(BASE + "/try?sim=1"); await p.check("#ok"); await p.click("text=Start");
      for (let i = 0; i < 6; i++) {
        await p.click("main button"); await p.waitForSelector("#misclick-bar button"); await S(700, 1500);
        const t = await p.evaluate(() => { const s = JSON.parse(sessionStorage.misclickStudy); return s.plan[s.i]; });
        await DO[t.task](p, who, t.version); const lost = t.version === "broken" || (t.version === "confusing" && R() < 0.5); await S(300, 1500);
        const bar = p.locator("#misclick-bar");
        if (lost && R() < 0.35) { await bar.locator("text=I’m stuck").click(); await S(800, 2500); }
        const gaveUp = lost && R() < (t.broken ? 0.8 : 0.3); await bar.locator(gaveUp ? "text=Give up" : "text=Done").click();
        await bar.locator(`text=${lost ? (R() < 0.85 ? "Yes" : "A little") : R() < 0.93 ? "No" : "A little"}`).click(); await p.waitForURL("**/try");
      }
      await p.waitForSelector("text=Thank you"); done++;
    } catch (e) { failed++; console.log("failed:", e.message.split("\n")[0], p.url()); await p.screenshot({ path: "/tmp/fail.png" }).catch(() => {}); }
    await ctx.close();
  }
  let left = N; await Promise.all(Array.from({ length: +process.env.AT_ONCE || 6 }, async () => { while (left-- > 0) await person(); }));
  await b.close(); console.log(`${done} people finished, ${failed} failed`);
})();
