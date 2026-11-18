// Trains a small model on the friend test and checks it fairly:  node train.js
// Each person is graded by a model that never saw any of their tasks.
//   --sim   use only simulated people, to check that this file works. Never saves a model.
const fs = require("fs"), path = require("path");
const { features, predict, NAMES, SAYS } = require("./public/features.js");
const { Engine, level, useRules } = require("./public/engine.js");
const { sessions, judge, tally } = require("./public/sessions.js");
const DATA = process.env.DATA || path.join(__dirname, "data.jsonl"), MODEL = process.env.MODEL || path.join(__dirname, "model.json"), sim = process.argv.includes("--sim");
const ENOUGH = { people: 8, stuck: 12, fine: 12 };

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const all = sessions(read(DATA)).filter((s) => s.sim === sim), list = all.filter((s) => s.stuck !== null);
const people = [...new Set(list.map((s) => s.person))], stuck = list.filter((s) => s.stuck).length, fine = list.length - stuck;
console.log(`${people.length} ${sim ? "simulated " : ""}people, ${list.length} tasks: ${stuck} stuck, ${fine} fine${all.length > list.length ? ` (${all.length - list.length} left out for answering "a little")` : ""}.`);
if (people.length < 3 || stuck < 3 || fine < 3) { console.log("Not enough to train on yet. Send the test link to more people."); process.exit(); }

// Looks at every task every 4 seconds, as the live dashboard would.
for (const s of list) {
  s.looks = [];
  for (let t = Math.min(s.start + 6000, s.end); ; t = Math.min(t + 4000, s.end)) {
    // When were they stuck? From when they said so, or the last 15 seconds before giving up.
    const y = !s.stuck ? 0 : t >= (s.said || s.end - 15000) ? 1 : null; // null: can't be sure, so not used for training
    s.looks.push({ t, x: features(s.events, t), y });
    if (t >= s.end) break;
  }
}

// Logistic regression, by gradient descent. Every task counts equally, however long it took.
function fit(train, pull = 0.03) {
  const rows = [];
  for (const s of train) { const use = s.looks.filter((l) => l.y !== null); for (const l of use) rows.push({ x: l.x, y: l.y, w: 1 / use.length }); }
  for (const y of [0, 1]) { const mine = rows.filter((r) => r.y === y), sum = mine.reduce((a, r) => a + r.w, 0); mine.forEach((r) => (r.w /= 2 * sum)); }
  const d = NAMES.length, mean = Array(d).fill(0), sd = Array(d).fill(0);
  for (const r of rows) for (let i = 0; i < d; i++) mean[i] += r.w * r.x[i];
  for (const r of rows) for (let i = 0; i < d; i++) sd[i] += r.w * (r.x[i] - mean[i]) ** 2;
  for (let i = 0; i < d; i++) sd[i] = Math.max(Math.sqrt(sd[i]), 0.15);
  const m = { mean, sd, weights: Array(d).fill(0), bias: 0, threshold: 0.5 };
  for (let step = 0; step < 1500; step++) {
    const g = m.weights.map((w) => pull * w); let b = 0;
    for (const r of rows) { const e = r.w * (predict(m, r.x) - r.y); b += e; for (let i = 0; i < d; i++) g[i] += e * (r.x[i] - mean[i]) / sd[i]; }
    for (let i = 0; i < d; i++) m.weights[i] -= 0.8 * g[i];
    m.bias -= 0.8 * b;
  }
  let best = -1; // the cut-off is chosen on the training people only
  for (let c = 0.3; c <= 0.96; c += 0.02) { const score = tally(grade(m, train, c)).balanced; if (score > best + 1e-9) { best = score; m.threshold = +c.toFixed(2); } }
  return m;
}
const grade = (m, group, cut = m.threshold) => group.map((s) => ({ session: s, alarm: s.looks.find((l) => predict(m, l.x) >= cut)?.t || 0 }));

const tested = people.flatMap((who) => grade(fit(list.filter((s) => s.person !== who)), list.filter((s) => s.person === who)));
let rules = null; try { rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(__dirname, "rules.json"), "utf8")); } catch {}
useRules(rules);
const simple = list.map((s) => { const c = s.events.filter((e) => e.type === "click"); const hit = c.find((e, i) => i > 1 && c[i - 2].key === e.key && c[i - 1].key === e.key && e.t - c[i - 2].t < 1500); return { session: s, alarm: hit ? hit.t : 0 }; });
const score = { model: tally(tested), rules: tally(judge(list, Engine, level.unsure)), simple: tally(simple) };

console.log("\n                      stuck people caught   false alarms   typical warning before the end");
for (const [name, r] of [["New model", score.model], [rules ? "Your rules" : "Starting rules", score.rules], ["3 fast clicks", score.simple]])
  console.log(`${name.padEnd(22)}${`${r.caught} of ${r.stuck}`.padEnd(22)}${`${r.falseAlarms} of ${r.fine}`.padEnd(15)}${r.caught ? Math.round(r.lead) + " seconds" : "-"}`);

const final = fit(list);
console.log("\nWhat the model listens to most:");
NAMES.map((n, i) => [n, final.weights[i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5).forEach(([n, w]) => console.log(`  ${w > 0 ? "more likely stuck:" : "less likely stuck:"} ${SAYS[n]}`));

const short = Object.entries(ENOUGH).filter(([k, n]) => ({ people: people.length, stuck, fine })[k] < n);
if (sim) console.log("\nThese people are simulated, so no model was saved. Don't quote these numbers.");
else if (short.length) console.log(`\nNot saved. Before it's worth trusting you need at least ${ENOUGH.people} people, ${ENOUGH.stuck} stuck tasks and ${ENOUGH.fine} fine ones.`);
else if (score.model.balanced <= score.rules.balanced) console.log("\nNot saved. The model isn't better than the rules yet, so the dashboard keeps using the rules.");
else {
  fs.writeFileSync(MODEL, JSON.stringify({ names: NAMES, ...final, people: people.length, tasks: list.length, tested: score.model, made: new Date().toISOString() }, null, 1));
  console.log("\nSaved. The model beat the rules, so the dashboard uses it from the next reload.");
}
