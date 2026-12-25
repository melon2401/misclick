const { draw, knot, curve } = MisclickScribble;
const $ = (id) => document.getElementById(id), NS = "http://www.w3.org/2000/svg";
const demo = window.MISCLICK_DEMO; // a recorded test, for the public page
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const svg = (tag, set) => { const n = document.createElementNS(NS, tag); for (const k in set) n.setAttribute(k, set[k]); return n; };
const post = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const shotUrl = (run, f) => (demo ? demo.shots[f] : `/runs/${run.id}/shot/${f}`);
const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
// A pixel mouse pointer. Its tip is at 0,0.
const POINTER = ["X", "XX", "XoX", "XooX", "XoooX", "XooooX", "XoooooX", "XooooooX", "XoooooooX", "XooooooooX", "XoooooXXXXX", "XooXooX", "XoX XooX", "XX  XooX", "X    XooX", "     XooX", "      XX"];
const pointer = (x, y, s) => { const g = svg("g", { transform: `translate(${x} ${y}) scale(${s})`, "shape-rendering": "crispEdges" }); POINTER.forEach((r, j) => [...r].forEach((c, i) => c !== " " && g.append(svg("rect", { x: i, y: j, width: 1.05, height: 1.05, fill: c === "X" ? "#12131c" : "#fff" })))); return g; };
let run = null, on = null, at = 0, pinned = false, playing = 0, feed = null, anim = 0;

// ---------- the line over the page ----------
// A squiggle at the pointer. More trouble means more loops. SIZE changes how big it is everywhere.
const SIZE = 2.2, loops = (h) => (h > 25 ? 12 + Math.round(h * 0.3) : 0);
const squiggle = (seed, h, k) => knot(seed).slice(0, loops(h)).map(([x, y]) => [x * k * SIZE, y * k * SIZE * 0.85]);
const face = window.misclickFace, mood = (v, s) => (!s ? "ok" : s.did === "Finished" ? (v.early ? "worried" : "happy") : heat(s) >= 55 || s.did === "Gave up" ? "mad" : heat(s) > 25 ? "worried" : "ok");
const bad = (s) => ["nothing", "error", "off"].includes(s.result);
const heat = (s) => Math.max(s.confused * 9, bad(s) ? 45 : 0, s.risk || 0); // 0-100
function trail(v, i) { // everything they did on this same view of the page, up to step i
  let a = i; while (a > 0 && v.steps[a - 1].url === v.steps[i].url && v.steps[a - 1].y === v.steps[i].y) a--;
  const pts = [], k = Math.max(0.55, v.steps[i].w / 1100);
  for (let n = a; n <= i; n++) {
    const s = v.steps[n]; if (!s.trail.length) continue; pts.push(...s.trail);
    const h = heat(s), [x, y] = s.trail[s.trail.length - 1];
    if (h > 25 && n === i) pts.push(...squiggle(n * 7 + v.id.length * 31 + 3, h, k).map(([dx, dy]) => [x + dx, y + dy, 1]), [x, y, 1]); // only for what just happened
  }
  return pts.flatMap((p, n) => { // long jumps get a slight arc, like a hand moving a mouse
    const q = pts[n + 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) < 160 * k) return [p];
    const dx = q[0] - p[0], dy = q[1] - p[1]; return [p, ...[0.25, 0.5, 0.75].map((t) => [p[0] + dx * t - dy * 0.5 * t * (1 - t), p[1] + dy * t + dx * 0.5 * t * (1 - t), p[2]])];
  });
}
const smooth = (p) => curve(p.length > 260 ? p.filter((_, i) => i % 2 === 0 || i === p.length - 1) : p);
function paint(pts, upto) {
  const box = $("line"); box.replaceChildren(); const p = pts.slice(0, upto); if (!p.length) return;
  box.append(svg("path", { d: smooth(p), class: "halo" })); let from = 0;
  for (let i = 1; i <= p.length; i++) if (i === p.length || !!p[i][2] !== !!p[from][2]) { const part = p.slice(Math.max(0, from - 1), i); if (part.length > 1) box.append(svg("path", { d: smooth(part), class: p[from][2] ? "hot" : "calm" })); from = i; }
  const e = p[p.length - 1]; box.append(pointer(e[0], e[1], Math.max(1.1, on.steps[at].w / 640)));
}
function show(v, i, move = true) {
  on = v; at = Math.max(0, Math.min(i, v.steps.length - 1)); const s = v.steps[at];
  put($("name"), v.name); $("scrub").max = Math.max(0, v.steps.length - 1); $("scrub").value = at; people();
  $("face").replaceChildren(face(v.id, mood(v, s))); const over = s && at === v.steps.length - 1 && v.state === "done" && { gaveup: "Gave up", finished: v.early ? "Not quite" : "Finished" }[v.outcome]; $("end").hidden = !over; if (over) ending(v, over);
  if (!s) { put($("say"), v.state === "waiting" ? "Waiting for their turn." : v.outcome === "error" ? "Couldn’t open the page." : "Just arrived."); put($("did"), v.error || ""); $("line").replaceChildren(); return; }
  put($("say"), s.say); put($("did"), `${s.did}. ${{ nothing: "Nothing happened.", error: "The page showed an error.", off: "It’s switched off.", wall: "Misclick never enters passwords, cards or real orders." }[s.result] || ""}`);
  put($("where"), s.url.replace(/^https?:\/\//, "")); $("shot").src = shotUrl(run, s.shot); $("shot").alt = `The page as ${v.name} saw it`;
  $("line").setAttribute("viewBox", `0 0 ${s.w} ${s.h}`); $("view").style.aspectRatio = `${s.w} / ${s.h}`;
  $("view").style.maxWidth = s.w < 500 ? "330px" : "";
  const pts = trail(v, at), old = at ? pts.length - (s.trail.length ? tailOf(v, at) : 0) : 0; cancelAnimationFrame(anim);
  if (!move || calm) return paint(pts, pts.length);
  const t0 = performance.now(), len = pts.length - old, ms = Math.min(1600, 300 + len * 14);
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); paint(pts, Math.max(1, Math.round(old + len * k))); if (k < 1) anim = requestAnimationFrame(step); }; step(t0);
}
// The last step ends in a little window over the page. Giving up opens a few, like an old computer having a bad day.
function ending(v, title) {
  const sad = title === "Gave up"; $("end").replaceChildren(...[0, 1, 2].slice(sad ? 0 : 2).map((i) => {
    const w = el("div", "", "win"), t = el("div", "", "t"), box = el("div", "", "in"); w.style.setProperty("--i", i - 2); t.append(el("span", title), el("i")); box.append(face(v.id, sad ? "mad" : v.early ? "worried" : "happy"), el("p", sad ? "Left the site." : v.early ? "Thinks it worked." : "Got it done!")); w.append(t, box);
    if (demo && sad && i === 2) { const go = el("button", "See it after the fix", "solid"); go.onclick = () => { open(demo.runs[1]); $("tale").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" }); }; w.append(go); } return w; }));
}
const tailOf = (v, i) => { const s = v.steps[i], h = heat(s); return s.trail.length + (h > 25 ? loops(h) + 1 : 0); };

// ---------- who's there ----------
const END = { finished: "Finished", gaveup: "Gave up", wall: "Stopped before private details", stopped: "Stopped", error: "Couldn’t open the page" };
function mini(box, peak, seed, live) { const d = draw({ seed, peak, width: 128, hotFrom: 30, live }); box.append(svg("path", { d: d.calm }), svg("path", { d: d.tail }), svg("path", { d: d.hot, class: "hot" })); if (live) box.append(svg("circle", { cx: d.end[0], cy: d.end[1], r: 5 })); }
const STATE = (v) => { const last = v.steps[v.steps.length - 1]; return v.state === "waiting" ? "Waiting" : v.state === "here" ? (last && heat(last) >= 60 ? "Struggling" : "Looking around") : v.early ? "Thinks it’s done" : v.outcome === "finished" && v.stuck === "yes" ? "Finished, but got stuck" : END[v.outcome]; };
const boxes = new Map(); // visitor -> its little window
function people() {
  run.visitors.forEach((v) => {
    let b = boxes.get(v);
    if (!b) { b = el("button", "", "one"); b.t = el("span", v.name, "t"); b.pic = el("span", "", "pic"); b.small = el("small"); b.append(b.t, b.pic, b.small); b.onclick = () => { pinned = true; stopPlay(); show(v, v.state === "here" ? v.steps.length - 1 : 0); if (v.state === "done") play(); }; boxes.set(v, b); }
    b.setAttribute("aria-pressed", v === on); const last = v.steps[v.steps.length - 1], m = v.outcome === "gaveup" ? "mad" : v.early ? "worried" : v.outcome === "finished" ? "happy" : mood(v, last), words = STATE(v);
    if (b.said !== m + words) { b.said = m + words; b.small.replaceChildren(face(v.id, m), el("span", words)); }
    const live = v.state === "here", s = live ? v.steps[v.steps.length - 1] : v.steps.slice().sort((x, y) => !!y.target - !!x.target || heat(y) - heat(x))[0], mark = s ? s.i + s.result + live : ""; if (!s || mark === b.mark) return; b.mark = mark;
    const H = s.w / 1.5, at = s.target || spotOf(v, s.i), z = s.w > 500 ? 1.7 : 1, W = s.w / z, h = H / z, x = Math.max(0, Math.min(s.w - W, at.x - W / 2)), y = Math.max(0, Math.min(Math.max(0, s.h - h), at.y - h / 2)), k = s.w / 620;
    const f = svg("svg", { viewBox: `${x} ${y} ${W} ${h}`, preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" }); f.append(svg("image", { href: shotUrl(run, s.shot), width: s.w, height: s.h }));
    if (heat(s) > 25) { const d = curve(squiggle(v.id.length * 7 + 2, heat(s), k * 0.8).map(([a, c]) => [at.x + a, at.y + c])); f.append(svg("path", { d, class: "halo" }), svg("path", { d, class: "hot" })); }
    f.append(pointer(at.x, at.y, k * 1.7)); b.pic.replaceChildren(f);
  });
  fill($("people"), run.visitors.map((v) => boxes.get(v)));
}
const fill = (box, list) => { if (list.length !== box.children.length || list.some((n, i) => box.children[i] !== n)) box.replaceChildren(...list); };
const spotOf = (v, i) => { const s = v.steps[i]; return v.steps.slice(0, i + 1).reverse().find((q) => q.target && q.url === s.url && q.y === s.y)?.target || { x: s.w / 2, y: s.h / 2 }; };
const stuckNow = (v) => v.outcome === "gaveup" || v.stuck === "yes" || v.early;
const N = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
function summary() {
  const ok = run.visitors.filter((v) => v.outcome !== "error"), n = ok.length, bad = ok.filter(stuckNow).length, quit = ok.filter((v) => v.outcome === "gaveup").length, early = ok.filter((v) => v.early).length;
  if (demo) return tell(); const top = run.issues[0]?.gaveUp.length ? `. ${run.issues[0].title}` : "";
  put($("headline"), !run.over ? `${N[run.visitors.filter((v) => v.state === "here").length] || "Some"} ${run.visitors.filter((v) => v.state === "here").length === 1 ? "visitor is" : "visitors are"} on your site` : !n ? "The visitors couldn’t open the page" : quit ? `${quit === n ? (n === 1 ? "The visitor" : n === 2 ? "Both" : `All ${n}`) : `${quit} of ${n}`} gave up${top}` : early ? `${early === n && n === 2 ? "Both" : `${early} of ${n}`} left thinking it worked, but it didn’t` : bad ? `Everyone finished, but ${bad} of ${n} got stuck on the way` : `${n === 1 ? "The visitor" : n === 2 ? "Both" : `All ${n}`} got through without trouble`);
  put($("summary"), `They were asked to: ${run.goal}${/[.!?]$/.test(run.goal) ? "" : "."} ${run.over ? `Visitors played by ${run.brain}${run.cost ? `, for about ${run.cost < 0.01 ? "1 cent" : "$" + run.cost.toFixed(2)}` : ""}.` : ""}`);
  $("stop").hidden = !!run.over; $("again").hidden = !run.over; report();
}

// The recorded page has two tests to switch between: before and after the fix.
const TALE = [["Before the fix", "All 5 gave up", "They pressed “Add to cart” and nothing happened.", "mad"], ["After the fix", "All 5 got through", "The keyboard went straight into their cart.", "happy"]];
function tell() {
  const now = demo.runs.indexOf(run), head = $("headline"); put(head, "See where customers get stuck on your website");
  put($("summary"), "Misclick sends AI visitors to use a site the way customers would. Here, five of them try to buy a keyboard from a made-up shop whose button is broken.");
  $("stop").hidden = $("again").hidden = true; let box = $("tale"); if (!box) { box = el("div"); box.id = "tale"; head.parentElement.append(box); }
  box.replaceChildren(...TALE.map(([when, what, why, m], i) => {
    const b = el("button", "", "side"), t = el("span", "", "t"), body = el("span", "", "in"), faces = el("span", "", "crowd"), words = el("span", "", "words"); b.setAttribute("aria-pressed", i === now); b.onclick = () => open(demo.runs[i]);
    t.append(el("span", when), el("em", i === now ? "Showing now" : "Click to see")); run.visitors.forEach((v) => faces.append(face(v.id, m))); words.append(el("strong", what), el("span", why)); body.append(faces, words); b.append(t, body); return b;
  })); report();
}

// ---------- the report ----------
const name = (id) => run.visitors.find((v) => v.id === id)?.name || id;
const working = new Map(); // issue key -> what's happening
function crop(x, fixed) {
  const v = run.visitors.find((v) => v.id === x.at?.visitor), s = v?.steps[x.at.i], b = el("button", "", "crop"); if (!s) return b;
  const spot = s.target || spotOf(v, x.at.i), img = { src: shotUrl(run, x.shot) }; b.setAttribute("aria-label", fixed ? `Watch ${v.name} use it` : `Watch ${v.name} get stuck here`);
  const z = Math.min(1, 520 / s.w) * 1.15, W = 340, H = 255, sc = Math.max(z, W / s.w), L = Math.min(0, Math.max(W - s.w * sc, W / 2 - spot.x * sc)), T = Math.min(0, Math.max(H - s.h * sc, H / 2 - spot.y * sc));
  const f = svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid slice" }), inside = svg("image", { href: img.src, x: L, y: T, width: s.w * sc, height: s.h * sc }), cx = L + spot.x * sc, cy = T + spot.y * sc;
  const d = curve(squiggle(x.key.length * 7 + 2, 30 + x.worst * 7, 0.8).map(([dx, dy]) => [cx + dx, cy + dy])); f.append(inside); if (!fixed) f.append(svg("path", { d, class: "halo" }), svg("path", { d, class: "hot" })); f.append(pointer(cx, cy, 1.5)); b.append(f);
  b.onclick = () => { pinned = true; stopPlay(); show(v, x.at.i); $("stage").scrollIntoView({ behavior: calm ? "auto" : "smooth" }); }; return b;
}
function diff(fix) {
  const box = el("div", "", "diff"); box.tabIndex = 0; box.setAttribute("role", "region"); box.setAttribute("aria-label", "Code changes");
  for (const e of fix.edits) {
    const a = e.find.split("\n"), b = e.replace.split("\n"); let s = 0, z = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; while (z < a.length - s && z < b.length - s && a[a.length - 1 - z] === b[b.length - 1 - z]) z++;
    box.append(el("div", e.file, "file")); for (const [list, c] of [[a.slice(Math.max(0, s - 1), s), ""], [a.slice(s, a.length - z), "was"], [b.slice(s, b.length - z), "now"], [a.slice(a.length - z, a.length - z + 1), ""]]) for (const l of list) box.append(el("div", l || " ", c));
  }
  return box;
}
const CHECK = { works: "Fixed. Nobody got stuck this time.", better: "Better, but not solved yet.", no: "This didn’t help. Draft another one.", failed: "The visitors couldn’t open the fixed page.", manual: "This site needs its own server, so Misclick can’t try the fix here. Apply it, then test again." };
function fixPart(x) {
  const fix = run.fixes.find((f) => f.key === x.key), box = el("div", "", "fix"), acts = el("div", "", "acts"), busy = working.get(x.key);
  if (fix) {
    box.append(el("h4", "Why it happens"), el("p", fix.cause), el("h4", "What the fix does"), el("p", fix.change), diff(fix));
    if (fix.after) { const p = el("div", "", "proof"); for (const [t, r, seed] of [["got stuck before", fix.before, 11], ["got stuck after the fix", fix.after, 24]]) { const d = el("div"), s = svg("svg", { viewBox: "0 0 128 66", "aria-hidden": "true" }); mini(s, r.n ? (r.stuck / r.n) * 92 : 0, seed); d.append(s, el("strong", `${r.stuck} of ${r.n}`), t); p.append(d); } box.append(p); }
    if (fix.checked) box.append(el("p", CHECK[fix.checked]));
  }
  if (demo) return box;
  const act = (text, path, body, solid) => { const b = el("button", text, solid ? "solid" : ""); b.disabled = !!busy; b.onclick = () => job(x.key, path, body); acts.append(b); };
  if (busy) { box.append(el("p", busy.text + (busy.error ? "" : "…"))); if (busy.retest) { const a = el("a", "Watch them"); a.href = "#" + busy.retest; a.target = "_blank"; acts.append(a); } if (busy.error) { working.delete(x.key); } else { box.append(acts); return box; } }
  if (run.over && run.folder) {
    if (!fix) act("Draft a fix", "fix", { key: x.key }, true);
    else { if (!fix.checked || fix.checked === "failed") act("Send the visitors back in", "check", { fix: fix.id }, true); if (fix.pr) { const a = el("a", "Open the draft pull request"); a.href = fix.pr; a.target = "_blank"; acts.append(a); } else if (fix.patch) act("Open a draft pull request", "pull", { fix: fix.id }); act("Draft another one", "fix", { key: x.key }); }
    if (fix?.patch) { const a = el("a", "Download the change"); a.href = `/runs/${run.id}/patch/${fix.id}`; a.download = "misclick-fix.patch"; acts.append(a); }
    if (fix?.retest) { const a = el("a", "Watch the second try"); a.href = "#" + fix.retest; a.target = "_blank"; acts.append(a); }
  } else if (run.over) box.append(el("p", "To get a drafted fix, add the site’s folder when you start a test."));
  box.append(acts); return box;
}
async function job(key, path, body) {
  const me = run; working.set(key, { text: "Starting" }); report();
  try {
    const r = await post(`/runs/${me.id}/${path}`, body), read = r.body.getReader(), dec = new TextDecoder(); let buf = "", end = null;
    for (;;) { const { value, done } = await read.read(); buf += dec.decode(value || new Uint8Array(), { stream: !done }); const lines = buf.split("\n"); buf = done ? "" : lines.pop(); for (const l of lines) if (l.trim()) { const m = JSON.parse(l); if (m.text) { working.set(key, m); if (run === me) report(); } else end = m; } if (done) break; }
    if (end?.error) working.set(key, { text: end.error, error: true }); else { working.delete(key); me.fixes = [...me.fixes.filter((f) => f.key !== key), end.fix]; }
  } catch { working.set(key, { text: "Lost contact with Misclick. Is it still running?", error: true }); }
  if (run === me) report();
}
// On the recorded page, "After the fix" ends with what the AI changed.
function changes() {
  const was = demo.runs[0], done = was.issues.filter((x) => was.fixes.some((f) => f.key === x.key)); $("report").hidden = !done.length; put($("reportTitle"), "What the AI changed");
  $("issues").replaceChildren(...done.map((x) => {
    const fix = was.fixes.find((f) => f.key === x.key), row = el("article", "", "issue"), words = el("div"), label = x.name.replace(/\W*\d+$/, "");
    let who, i = -1; for (const v of run.visitors) if (i < 0 && v.id !== "phone") { i = v.steps.findIndex((s) => s.target && s.did.includes(`"${label}`)); who = v; }
    const p = el("div", "", "proof"); for (const [t, r, m] of [["stuck before", fix.before, "mad"], ["stuck after", fix.after, "happy"]]) { const d = el("div"), faces = el("div", "", "crowd"); x.who.slice(0, 6).forEach((id) => faces.append(face(id, m))); d.append(faces, el("strong", `${r.stuck} of ${r.n}`), t); p.append(d); }
    words.append(el("h3", `“${label}” works now`), p, el("h4", "What was wrong"), el("p", fix.cause), el("h4", "What the AI wrote"), el("p", fix.change), diff(fix));
    row.append(i < 0 ? el("div") : crop({ ...x, at: { visitor: who.id, i }, shot: (who.steps[i + 1] || who.steps[i]).shot }, true), words); return row;
  }));
}
function report() {
  if (demo && run === demo.runs[1]) return changes();
  const list = run.issues; $("report").hidden = !list.length; if (!list.length) return;
  put($("reportTitle"), run.issues.length === 1 ? "One place people get stuck" : `${run.issues.length} places people get stuck, worst first`);
  $("issues").replaceChildren(...list.map((x) => {
    const row = el("article", "", "issue"), words = el("div"), all = run.visitors.length, q = el("ul", "", "quotes");
    const kind = x.kinds.early ? x.missing ? `Still missing: ${x.missing.replace(/[.!?]?$/, ".")}` : "A second look found that part of the goal never happened." : x.kinds.nothing ? "Misclick saw the clicks do nothing." : x.kinds.error ? "Misclick saw the page show an error." : x.kinds.off ? "Misclick saw them press a switched-off button." : "The page works, but visitors said it confused them.";
    words.append(el("h3", x.title), el("p", `${x.who.length} of ${all} visitors${x.gaveUp.length ? `, and ${x.gaveUp.length} gave up here` : ""}. ${new Set(list.map((y) => y.page)).size > 1 ? `Page: ${x.page}. ` : ""}${kind}`));
    for (const c of x.quotes) { const li = el("li"); li.append(face(c.who, "mad"), el("b", name(c.who)), el("span", `“${c.say}”`)); q.append(li); }
    words.append(q, fixPart(x)); row.append(crop(x), words); return row;
  }));
}

// ---------- playing it back ----------
function stopPlay() { clearTimeout(playing); playing = 0; put($("play"), "Play"); }
function play() { put($("play"), "Pause"); const tick = () => { if (at >= on.steps.length - 1) return stopPlay(); show(on, at + 1); playing = setTimeout(tick, 2600); }; playing = setTimeout(tick, 2200); }
$("play").onclick = () => { if (playing) return stopPlay(); pinned = true; if (at >= on.steps.length - 1) show(on, 0); play(); };
$("prev").onclick = () => { pinned = true; stopPlay(); show(on, at - 1); }; $("next").onclick = () => { pinned = true; stopPlay(); show(on, at + 1); };
$("scrub").oninput = (e) => { pinned = true; stopPlay(); show(on, +e.target.value, false); };

// ---------- opening a test ----------
function open(r) {
  run = r; pinned = false; boxes.clear(); stopPlay(); $("form").hidden = $("hero").hidden = true; $("past").hidden = true; $("doing").hidden = $("stage").hidden = false; summary();
  const worst = demo && r === demo.runs[1] ? r.visitors.slice().sort((a, b) => b.steps.length - a.steps.length)[0] : r.visitors.slice().sort((a, b) => stuckNow(b) - stuckNow(a) || Math.max(0, ...b.steps.map(heat)) - Math.max(0, ...a.steps.map(heat)))[0], here = r.visitors.find((v) => v.state === "here");
  show(r.over ? worst : here || r.visitors[0], r.over ? 0 : 1e3, !r.over); if (r.over && !calm) { show(worst, 0); play(); }
}
function hear(m) {
  if (m.run) { if (!run || run.id !== m.run.id) open(m.run); return; }
  if (m.issues) run.issues = m.issues; if (m.cost !== undefined) run.cost = m.cost;
  if (m.over) { run.over = m.over; feed.close(); summary(); return; }
  const v = run.visitors.find((x) => x.id === m.visitor); if (!v) return;
  if (m.step) v.steps[m.step.i] = m.step; if (m.state) v.state = m.state; if (m.outcome) Object.assign(v, { outcome: m.outcome, stuck: m.stuck, tired: m.tired, early: m.early, missing: m.missing, error: m.error, reasons: m.reasons });
  // Follows whoever is having the hardest time, unless you've picked someone.
  if (m.step && !pinned) { const live = run.visitors.filter((x) => x.state === "here" && x.steps.length), hard = live.sort((a, b) => heat(b.steps[b.steps.length - 1]) - heat(a.steps[a.steps.length - 1]))[0]; if (v === on || !on?.steps.length || on.state === "done" || (hard === v && heat(m.step) > 60)) show(v, m.step.i); else people(); }
  else if (m.step && v === on && !playing) show(v, m.step.i); else people();
  summary();
}
function follow(id) {
  feed?.close(); run = null; feed = new EventSource(`/runs/${id}/live`); feed.onmessage = (e) => { const m = JSON.parse(e.data); hear(m); if (m.run?.over) feed.close(); }; feed.onerror = () => { if (!run) { feed.close(); location.hash = ""; } };
}
const route = () => { const id = location.hash.slice(1); if (/^[a-z0-9]{8}$/.test(id)) follow(id); else home(); };

// ---------- the form ----------
const localSite = (u) => /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u.trim());
async function home() {
  feed?.close(); run = null; stopPlay(); $("form").hidden = $("hero").hidden = false; $("doing").hidden = $("stage").hidden = $("report").hidden = true;
  const list = await fetch("/runs").then((r) => r.json()).catch(() => []); $("past").hidden = !list.length;
  $("tests").replaceChildren(...list.map((r) => { const a = el("a", "", "test"); a.href = "#" + r.id; a.append(el("b", r.url.replace(/^https?:\/\//, "").replace(/\/$/, "")), el("span", r.goal), el("span", r.over ? `${r.stuck} of ${r.people} got stuck` : "Running")); return a; }));
}
async function setup() {
  const s = await fetch("/ai").then((r) => r.json()), start = ["hurry", "careful", "new", "phone", "keyboard"];
  $("who").replaceChildren(...s.people.map((p) => { const l = el("label"), c = el("input"); c.type = "checkbox"; c.value = p.id; c.checked = start.includes(p.id); l.title = p.about; l.append(c, face(p.id, c.checked ? "happy" : "ok"), el("span", p.name)); c.onchange = () => l.querySelector(".face").replaceWith(face(p.id, c.checked ? "happy" : "ok")); return l; }));
  $("more").hidden = !s.local;
  if (s.brain.kind === "none") { $("go").disabled = true; put($("ready"), "First connect an AI model. Put ANTHROPIC_API_KEY=your-key in the .env file in Misclick’s folder, or start Ollama for a free one, then reload."); }
  else put($("ready"), `Visitors will be played by ${s.brain.name}.`);
  const permit = () => { const u = $("url").value; $("permit").hidden = !u.trim() || localSite(u); }; $("url").oninput = permit;
  document.querySelectorAll("#try button").forEach((b) => (b.onclick = () => { $("url").value = location.origin + b.dataset.url; $("goal").value = b.dataset.goal; permit(); $("go").focus(); }));
  $("form").onsubmit = async (e) => {
    e.preventDefault(); $("go").disabled = true; put($("ready"), "Opening the site");
    const r = await post("/runs", { url: $("url").value.trim(), goal: $("goal").value, who: [...document.querySelectorAll("#who input:checked")].map((c) => c.value), permission: $("permission").checked && !$("permit").hidden, folder: $("folder").value.trim() }).then((r) => r.json()).catch(() => ({ error: "Can’t reach Misclick. Is it still running?" }));
    $("go").disabled = false; put($("ready"), r.error || ""); if (r.id) location.hash = r.id;
  };
  $("stop").onclick = () => { $("stop").disabled = true; post(`/runs/${run.id}/stop`, {}).finally(() => ($("stop").disabled = false)); };
  $("again").onclick = () => (location.hash = ""); addEventListener("hashchange", route); route();
}
// The picture on the opening screen: a shop with a dead button.
function hero() {
  const a = $("art"), r = (x, y, w, h, fill, more) => a.append(svg("rect", { x, y, width: w, height: h, fill, ...more }));
  const word = (x, y, t, size, fill, more) => { const n = svg("text", { x, y, fill, "font-size": size, "font-weight": 700, "font-family": "Arial, sans-serif", ...more }); n.textContent = t; a.append(n); };
  const ink = "#12131c", face = "#ebe6de";
  r(0, 0, 520, 330, "#fff"); r(0, 0, 520, 42, face); word(20, 27, "Tiny Signal", 18, ink, { "font-family": "Pixel, monospace" }); word(442, 26, "Cart 0", 12.5, ink); r(0, 42, 520, 1, ink);
  [["radio", "Pocket Radio"], ["keyboard", "Jelly Keyboard"], ["lamp", "Lava Lamp"]].forEach(([f, t], i) => { const x = 22 + i * 164; r(x, 60, 148, 232, face, { stroke: ink }); r(x + 3, 63, 142, 24, "#bcd9f6"); word(x + 10, 79.5, t, 12.5, ink); const pic = svg("svg", { x: x + 3, y: 90, width: 142, height: 142, viewBox: "30 0 580 580" }); pic.append(svg("image", { href: `/sites/shop/img/${f}.jpg`, width: 640, height: 580 })); a.append(pic); r(x + 9, 246, 130, 34, face, { stroke: ink }); word(x + 74, 267, "Add to cart", 12.5, ink, { "text-anchor": "middle" }); });
  const k = squiggle(9, 90, 0.8).map(([x, y]) => [300 + x, 264 + y]), d = curve([[462, 34], [430, 62], [372, 58], [344, 120], [336, 220], ...k, [300, 264]]), h = svg("path", { d, class: "halo", pathLength: 1 }), p = svg("path", { d, class: "hot", pathLength: 1, style: "stroke-width:2.6" }); a.append(h, p, pointer(300, 264, 2.2));
  if (!calm) for (const n of [h, p]) n.animate([{ strokeDasharray: "0 1" }, { strokeDasharray: "1 0" }], { duration: 2400, easing: "cubic-bezier(.4,0,.3,1)" });
}
$("heroface").append(face("hurry", "mad"));
if (demo) open(demo.runs[0]); else { hero(); setup(); }
