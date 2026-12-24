const { Engine, RULES, level, useRules } = MisclickEngine, { sessions, judge, tally } = MisclickSessions;
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; return n; };
const SIGNS = [
  ["deadClick", "A click that does nothing", "Happens once by accident, too"],
  ["rageClick", "Three fast clicks on the same dead thing", "Added on top of the single clicks"],
  ["failed", "An error after pressing a button", "Doubles if it happens again"],
  ["backForth", "Going back and forth between two pages", "A, B, then A and B again"],
  ["rewrite", "Changing the same field over and over", "Third time back, or lots of deleting"],
  ["shake", "Shaking the mouse", "Compared with what’s normal on the site"],
  ["hunt", "Scrolling up and down to look for something", "Compared with what’s normal on the site"],
  ["stall", "Stopping halfway through a form", "About 20 seconds, or longer on slow sites"],
  ["exit", "Moving to the tab bar while already struggling", ""],
];
const first = (k) => (Array.isArray(RULES[k].points) ? RULES[k].points[0] : RULES[k].points);
const START = { points: Object.fromEntries(SIGNS.map(([k]) => [k, first(k)])), unsure: level.unsure };
const TASK = { cart: "Add to cart", two: "Two in the cart", price: "Cheapest on sale", date: "Date of a post", message: "Send a message", list: "To-do list" };
let list = [], timer = 0;

function slider(key, name, note, value, max) {
  const row = el("div"), words = el("div"), input = el("input"), out = el("output", String(value));
  row.className = "rule"; input.type = "range"; input.min = 0; input.max = max; input.value = value; input.id = "r-" + key; input.setAttribute("aria-label", name);
  words.append(el("b", name), el("small", note)); row.append(words, input, out);
  input.oninput = () => { out.textContent = input.value; $("saved").textContent = ""; clearTimeout(timer); timer = setTimeout(score, 120); };
  $("list").append(row);
}
const values = () => ({ points: Object.fromEntries(SIGNS.map(([k]) => [k, +$("r-" + k).value])), unsure: +$("r-unsure").value, why: $("why").value });
function draw(v) {
  $("list").replaceChildren();
  for (const [k, name, note] of SIGNS) slider(k, name, note, Math.round(v.points[k] ?? START.points[k]), 60);
  slider("unsure", "Score that counts as struggling", "Lower catches more people, but gives more false alarms", v.unsure, 90);
  $("r-unsure").min = 5;
}
function score() {
  useRules(values());
  const results = judge(list, Engine, level.unsure), t = tally(results);
  $("caught").textContent = `${t.caught} of ${t.stuck} stuck people caught`;
  $("false").textContent = `${t.falseAlarms} of ${t.fine} others flagged by mistake`;
  const wrong = results.filter((r) => r.session.stuck !== null && r.session.stuck !== !!r.alarm);
  $("wrongTitle").textContent = wrong.length ? "What it got wrong" : "";
  $("wrong").replaceChildren(...wrong.slice(0, 12).map((r) => el("li", `${r.session.stuck ? "Missed" : "False alarm"}: ${TASK[r.session.task] || r.session.task}. ${r.reasons.length ? r.reasons.join(". ") : "No signs seen"}.`)));
}
$("save").onclick = async () => {
  const r = await fetch("/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values()) }).catch(() => null);
  $("saved").textContent = r?.ok ? "Saved. Reload the dashboard to use them." : "Couldn’t save. Is Misclick still running?";
};
$("reset").onclick = () => { draw(START); score(); $("saved").textContent = "Not saved yet"; };

Promise.all([fetch("/settings"), fetch("/study-data")].map((p) => p.then((r) => r.json()))).then(([s, data]) => {
  const real = sessions(data.real).filter((x) => !x.sim), use = real.length >= 6 ? real : sessions(data.sample);
  list = use;
  const n = new Set(real.map((x) => x.person)).size;
  $("source").textContent = use === real ? `Tested on ${real.length} tasks from ${n} ${n === 1 ? "person" : "people"}.` : "Tested on made-up visitors for now. This switches to your friends’ results once they’ve finished 6 tasks.";
  draw({ points: s.rules?.points || START.points, unsure: s.rules?.unsure || START.unsure });
  $("why").value = s.rules?.why || "";
  score();
});
