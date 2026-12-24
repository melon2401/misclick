// Deletes everything one person did in the test:  node forget.js THEIR-CODE   (stop the server first)
const fs = require("fs"), path = require("path"), FILE = process.env.DATA || path.join(__dirname, "data.jsonl"), code = (process.argv[2] || "").toUpperCase();
if (!code || !fs.existsSync(FILE)) { console.log("Use: node forget.js CODE"); process.exit(1); }
const all = fs.readFileSync(FILE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const theirs = new Set(all.filter((b) => b.events.some((e) => e.person === code)).map((b) => b.visitor));
fs.writeFileSync(FILE, all.filter((b) => !theirs.has(b.visitor)).map((b) => JSON.stringify(b) + "\n").join(""));
console.log(`Deleted ${theirs.size} tasks from ${code}.`);
