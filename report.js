// Saves finished tests as a folder you can read or share: one table, every step, and the raw data.
//   node report.js results/my-test RUN_ID RUN_ID ...
const fs = require("fs"), path = require("path"), runs = require("./ai/run.js");
const [out, ...ids] = process.argv.slice(2);
if (!out || !ids.length) { console.log("Use it like this: node report.js results/my-test RUN_ID RUN_ID"); process.exit(1); }
fs.mkdirSync(path.join(out, "data"), { recursive: true }); fs.mkdirSync(path.join(out, "screens"), { recursive: true });
const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " "), site = (r) => r.url.replace(/^https?:\/\//, "").replace(/^localhost:\d+\/sites\/(\w+)\/$/, "Practice $1").replace(/^localhost:\d+\/fixed\/.*$/, "Practice shop, after the fix").replace(/\/$/, "");
const RESULT = { nothing: "Nothing happened", error: "The page showed an error", off: "It was switched off", wall: "Misclick stopped here" };
const how = (v) => v.outcome === "error" ? `Error: ${v.error}` : v.early ? "Thought they were done, but weren't" : { finished: v.stuck === "yes" ? "Finished, but got stuck on the way" : "Finished", gaveup: "Gave up", wall: "Stopped before private details", stopped: "Stopped" }[v.outcome];
const all = ids.map((id) => { const r = runs.load(id); if (!r) throw new Error(`There's no test called ${id}.`); return r; }), rows = [], long = [];
for (const r of all) {
  for (const v of r.visitors) rows.push(`| [${cell(site(r))}](#${r.id}) | ${cell(r.goal)} | ${v.name} | ${cell(how(v))} | ${v.steps.length} |`);
  long.push(`<a id="${r.id}"></a>\n\n### ${site(r)}\n\nGoal: ${r.goal}. Played by \`${r.brain}\`, ${new Date(r.at).toISOString().slice(0, 16).replace("T", " ")} UTC, ${Math.round((r.over - r.at) / 1000)} seconds. [Raw data](data/${r.id}.json)\n`);
  for (const x of r.issues.slice(0, 3)) long.push(`- **${x.title}** (${x.who.length} of ${r.visitors.length} visitors, ${x.kinds.early ? "found by a second AI check" : x.measured ? "measured by Misclick" : "only what they said"})`);
  if (!r.issues.length) long.push("- No problems reported.");
  for (const v of r.visitors) {
    long.push(`\n**${v.name}: ${how(v)}**\n\n| | What they thought | What they did | What happened |\n|---|---|---|---|`);
    v.steps.forEach((s, i) => long.push(`| ${i + 1} | ${cell(s.say)} | ${cell(s.did)} | ${RESULT[s.result] || cell(s.after || "")} |`));
    const last = v.steps[v.steps.length - 1]; if (last) { const f = `${r.id}-${last.shot}`; fs.copyFileSync(path.join(runs.DIR, r.id, last.shot), path.join(out, "screens", f)); long.push(`\n[What was on their screen at the end](screens/${f})`); }
  }
  long.push(""); fs.writeFileSync(path.join(out, "data", r.id + ".json"), JSON.stringify({ ...r, folder: undefined }, null, 1));
}
fs.writeFileSync(path.join(out, "RUNS.md"), `# Every step of every visit\n\n| Site | Goal | Visitor | How it ended | Steps |\n|---|---|---|---|---|\n${rows.join("\n")}\n\n${long.join("\n")}\n`);
console.log(`Saved ${all.length} tests to ${out}`); process.exit(0);
