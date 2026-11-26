// Sends AI visitors through the same six tasks that people do, so the two can be compared.
const fs = require("fs"), runs = require("./run.js"), { TASKS, VERSIONS } = require("../public/tasks.js");
let going = null; // { done, all, cost, stop }

async function begin(origin, who) {
  if (going) throw new Error("The AI visitors are already taking the test.");
  const all = Object.keys(TASKS).flatMap((task) => VERSIONS.map((version) => ({ task, version }))).sort(() => Math.random() - 0.5);
  going = { done: 0, all: all.length, cost: 0, stop: false, error: "" }; const me = going;
  (async () => {
    try {
      for (const c of all) {
        if (me.stop) break;
        const text = TASKS[c.task][1], study = { ...c, person: "AI", i: 0, going: true, told: true, quiet: true, plan: [{ ...c, text, broken: c.version === "broken" }] };
        const { finished } = await runs.start({ url: origin + TASKS[c.task][0], goal: text, who, study });
        me.cost += (await finished).cost; me.done++;
      }
    } catch (e) { me.error = e.message; }
    me.over = true; setTimeout(() => { if (going === me) going = null; }, me.error ? 15000 : 1500);
  })();
}
const stop = () => { if (going) going.stop = true; };

// One row for each task and version: how many people, and how many AI visitors, got stuck.
function results(sessions) {
  const rows = Object.keys(TASKS).flatMap((task) => VERSIONS.map((version, i) => ({ task, version, goal: TASKS[task][1], what: i ? TASKS[task][1 + i] : "Works", people: { n: 0, stuck: 0 }, ai: { n: 0, stuck: 0 }, say: "" })));
  const at = (t, v) => rows.find((r) => r.task === t && r.version === v);
  for (const s of sessions) { if (s.stuck === null) continue; const r = at(s.task, s.version); if (r) { r.people.n++; r.people.stuck += s.stuck; } }
  for (const id of fs.existsSync(runs.DIR) ? fs.readdirSync(runs.DIR) : []) {
    const run = runs.load(id); if (!run?.study || !run.over) continue; const r = at(run.study.task, run.study.version); if (!r) continue;
    for (const v of run.visitors) { if (/^(error|stopped)$/.test(v.outcome) || (v.stuck === "little" && v.outcome !== "gaveup")) continue; const bad = v.outcome === "gaveup" || v.stuck === "yes" || !!v.early; r.ai.n++; r.ai.stuck += bad; if (bad) r.say = v.steps.slice().sort((a, b) => b.confused - a.confused)[0]?.say || r.say; }
  }
  return { rows, going: going && { done: going.done, all: going.all, cost: going.cost, error: going.error, over: !!going.over } };
}
module.exports = { begin, stop, results };
