const $ = (id) => document.getElementById(id), NS = "http://www.w3.org/2000/svg";
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const HALF = 0.5, FEW = 3; // a problem is something at least half got stuck on, and at least 3 people have to have tried it
function cell(r, seed) {
  const box = el("div"); if (!r.n) { box.append(el("span", "Nobody yet", "none")); return box; }
  const s = document.createElementNS(NS, "svg"), d = MisclickScribble.draw({ seed, peak: (r.stuck / r.n) * 95, width: 128, hotFrom: 30 }); s.setAttribute("viewBox", "0 4 128 58"); s.setAttribute("aria-hidden", "true");
  for (const [k, c] of [["calm", ""], ["tail", ""], ["hot", "hot"]]) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d[k]); p.setAttribute("class", c); s.append(p); }
  box.append(s, el("span", `${r.stuck} of ${r.n}`)); return box;
}
async function load() {
  const d = await fetch("/compare-data").then((r) => r.json()).catch(() => null); if (!d) return;
  const both = d.rows.filter((r) => r.people.n >= FEW && r.ai.n), hard = both.filter((r) => r.people.stuck / r.people.n >= HALF), easy = both.filter((r) => r.people.stuck / r.people.n < HALF), hit = hard.filter((r) => r.ai.stuck / r.ai.n >= HALF), wrong = easy.filter((r) => r.ai.stuck / r.ai.n >= HALF);
  const ppl = d.rows.reduce((n, r) => n + r.people.n, 0), ai = d.rows.reduce((n, r) => n + r.ai.n, 0);
  put($("found"), hard.length ? `AI visitors found ${hit.length} of the ${hard.length} problems that stopped people` : "Do AI visitors get stuck where people do?");
  put($("summary"), both.length ? `They also struggled with ${wrong.length} of ${easy.length} things people found fine. Based on ${ppl} tasks by people and ${ai} by AI. A problem counts when at least half got stuck, and at least ${FEW} people tried it.` : `Same six tasks, same broken and confusing parts, both groups. So far: ${ppl} ${ppl === 1 ? "task" : "tasks"} by people and ${ai} by AI. Each part needs at least ${FEW} people before it counts.`);
  $("rows").replaceChildren(...d.rows.map((r, i) => { const row = el("div", "", "row"), w = el("div"); w.append(el("b", r.what), el("small", r.goal)); if (r.say) w.append(el("small", `AI visitor: “${r.say}”`)); row.append(w, cell(r.people, i * 5 + 1), cell(r.ai, i * 5 + 3)); return row; }));
  const g = d.going; $("run").hidden = !!g && !g.error; $("stop").hidden = !g || !!g.error;
  put($("ready"), g?.error || (g ? `${g.done} of ${g.all} parts done${g.cost ? `, about $${g.cost.toFixed(2)} so far` : ""}` : d.brain ? `Played by ${d.brain}. 36 visits, about 20 minutes.` : "Connect an AI model first. The README explains how."));
  $("run").disabled = !d.brain; if (g) setTimeout(load, 3000);
}
const send = (b) => fetch("/compare-run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
$("run").onclick = async () => { const r = await send({ who: ["hurry", "careful"] }); if (r.error) put($("ready"), r.error); else load(); };
$("stop").onclick = () => send({ stop: true }).then(load);
load();
