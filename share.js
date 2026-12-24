// Starts Misclick and a free public link to it, so friends can take the test from their own computers.
// Your laptop has to stay awake while they do. Press Ctrl+C to close the link.
const { spawn } = require("child_process");
const server = require("./server.js"), login = require("./login.js");
server.on("listening", () => {
  const port = server.address().port;
  if (!login.ready()) console.log(`\nFirst choose a password at http://localhost:${port}. I'll open the link after that.`);
  const wait = setInterval(() => {
    if (!login.ready()) return;
    clearInterval(wait);
    console.log("\nOpening a public link. The first time takes about a minute.");
    const p = spawn("npx", ["--yes", "cloudflared", "tunnel", "--url", `http://localhost:${port}`], { shell: process.platform === "win32" });
    let done = false, log = "";
    const look = (d) => {
      log = (log + d).slice(-4000);
      const m = !done && log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
      if (m) { done = true; console.log(`\n  Send this to your friends:  ${m[0]}/try\n  Your dashboard:             http://localhost:${port}\n\nKeep this window open. The link stops working when you close it.`); }
    };
    p.stdout.on("data", look); p.stderr.on("data", look);
    p.on("error", () => console.log("Couldn't start the link. Is Node installed with npx?"));
    p.on("exit", () => { console.log(done ? "\nThe link has closed." : "\nThe link didn't open. Here's what it said:\n" + log); process.exit(done ? 0 : 1); });
    for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => p.kill());
  }, 1000);
});
