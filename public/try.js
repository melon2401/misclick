// The friend test: consent, then six short tasks, then thank you.
const { TASKS, VERSIONS } = MisclickTasks;
const card = document.getElementById("card"), sim = new URLSearchParams(location.search).has("sim");
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const save = (s) => (sessionStorage.misclickStudy = JSON.stringify(s));
const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let study; try { study = JSON.parse(sessionStorage.misclickStudy || "null"); } catch {}

function intro() {
  const ok = el("input"); ok.type = "checkbox"; ok.id = "ok";
  const label = el("label", "", "tick"); label.append(ok, "I’m happy to take part");
  const start = el("button", "Start", "solid"), warn = el("p");
  warn.setAttribute("role", "status");
  const list = el("ul");
  ["It records your clicks, scrolling, mouse movement, and which boxes you type in.", "It never records what you type, and doesn’t ask for your name.", "The results are used to teach a program to notice when people get stuck."].forEach((t) => list.append(el("li", t)));
  card.replaceChildren(el("h1", "Can you finish six small tasks?"),
    el("p", "You’ll use a few practice websites for about 8 minutes. Some things are broken or confusing on purpose, so if you can’t finish something, it isn’t your fault. Try as you normally would, then press Give up."),
    list, el("p", "You can stop at any time by closing the page."), label, start, warn);
  start.onclick = async () => {
    if (!ok.checked) { warn.textContent = "Tick the box first if you’re happy to take part."; return; }
    // Ad blockers can stop the recording, so check before anyone spends 8 minutes on it.
    const works = await Promise.all([fetch("/misclick.js").then((r) => r.ok), fetch("/collect", { method: "POST", body: JSON.stringify({ site: "check", visitor: "", events: [] }) }).then((r) => r.ok)]).then((a) => a.every(Boolean), () => false);
    if (!works) { warn.textContent = "Something is blocking this test, probably an ad blocker. Turn it off for this page, then press Start again."; return; }
    const names = mix(Object.keys(TASKS)), kinds = mix([...VERSIONS, ...VERSIONS]); // two of each, in random order
    const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", person = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => letters[n % letters.length]).join("");
    save((study = { person, sim, i: 0, going: false, plan: names.map((task, i) => ({ task, text: TASKS[task][1], version: kinds[i], broken: kinds[i] === "broken" })) }));
    next();
  };
}
function next() {
  const t = study.plan[study.i];
  if (!t) return thanks();
  const b = el("button", study.i ? "Next task" : "Start the first task", "solid");
  card.replaceChildren(el("p", `Task ${study.i + 1} of ${study.plan.length}`), el("h1", t.text), el("p", "The task stays at the bottom of the screen while you work."), b);
  b.onclick = () => { study.going = true; study.told = false; sessionStorage.removeItem("misclick"); save(study); location.href = TASKS[t.task][0]; };
  b.focus();
}
function thanks() {
  card.replaceChildren(el("h1", "That’s everything. Thank you!"), el("p", `Your code is ${study.person}. If you ever want your results deleted, send that code to whoever gave you this link.`), el("p", "You can close this page now."));
}
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
if (matchMedia("(pointer: coarse)").matches && innerWidth < 900) card.append(el("h1", "Please open this on a computer"), el("p", "The test needs a mouse or trackpad, so it doesn’t work on phones."));
else study ? next() : intro();
