// Only does something for people taking the friend test (started from /try).
// Shows the task bar, and makes each task work, be confusing, or be broken.
(() => {
  let study; try { study = JSON.parse(sessionStorage.misclickStudy || "null"); } catch {}
  const now = study && study.plan[study.i];
  if (!now || !study.going) return;
  window.misclickConsent = true; // they agreed on the first page
  const id = (sessionStorage.misclick ||= crypto.randomUUID());
  const site = location.pathname.split("/")[2];
  const tell = (e) => fetch("/collect", { method: "POST", body: JSON.stringify({ site, visitor: id, now: Date.now(), events: [{ t: Date.now(), ...e }] }), keepalive: true });
  if (!study.told) {
    study.told = true; sessionStorage.misclickStudy = JSON.stringify(study);
    tell({ type: "task", task: now.task, broken: now.broken, version: now.version, person: study.person, sim: !!study.sim });
  }

  // ---------- working and broken versions ----------
  const on = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
  const withText = (t) => [...document.querySelectorAll("a.btn,button.btn")].filter((b) => b.textContent.trim() === t);
  function cartWorks() {
    let n = 0;
    withText("Add to cart").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault(); n += Math.max(1, parseInt(document.getElementById("inputQuantity")?.value) || 1);
      on(".badge.rounded-pill", (x) => (x.textContent = n));
      const was = b.innerHTML; b.textContent = "Added"; setTimeout(() => (b.innerHTML = was), 1500);
    }));
  }
  const later = (fn, ms) => setTimeout(fn, ms);
  const HOW = now.version || (now.broken ? "broken" : "works"), broken = HOW === "broken", confusing = HOW === "confusing";
  const SETUP = {
    cart: () => {
      if (!broken && !confusing) cartWorks();
      let n = 0;
      if (confusing) withText("Add to cart").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); later(() => on(".badge.rounded-pill", (x) => (x.textContent = ++n)), 4000); }));
    },
    two: () => {
      if (!broken && !confusing) cartWorks();
      if (confusing) {
        const b = withText("Add to cart")[0], foot = document.querySelector("section + section h2"), size = document.createElement("p"), note = document.createElement("p");
        size.innerHTML = '<label>Colour <select><option value="">-</option><option>Pink</option><option>Lilac</option><option>Mint</option></select></label>'; foot.before(size); b.parentElement.after(note);
        b.addEventListener("click", () => {
          note.replaceChildren();
          if (!size.querySelector("select").value) return later(() => { note.setAttribute("role", "alert"); note.textContent = "Selection required."; }, 200);
          on(".badge.rounded-pill", (x) => (x.textContent = parseInt(document.getElementById("inputQuantity").value) || 1)); note.textContent = "Added";
        });
      }
    },
    price: () => {
      if (!broken && !confusing) return;
      on(".text-decoration-line-through", (old) => {
        const box = old.parentElement, full = parseFloat(old.textContent.slice(1)); let price = 0;
        [...box.childNodes].forEach((n) => { if (n.nodeType === 3 && n.textContent.includes("$")) { price = parseFloat(n.textContent.trim().slice(1)); n.remove(); } });
        box.querySelector("sup")?.remove();
        if (confusing) return box.append(` ${Math.round((1 - price / full) * 100)}% off`);
        const a = document.createElement("a"); a.href = "#"; a.textContent = "See price"; box.append(" ", a);
      });
    },
    date: () => on(".post-preview", (p) => {
      if (!/Failure/.test(p.textContent)) return;
      if (broken) return p.remove();
      const meta = p.querySelector(".post-meta");
      if (confusing) { const full = meta.innerHTML, a = document.createElement("a"); a.href = "#details"; a.textContent = "Details"; meta.replaceChildren(a); a.onclick = (e) => { e.preventDefault(); meta.innerHTML = full; }; }
    }),
    message: () => {
      const send = document.getElementById("submitButton"), form = document.getElementById("contactForm");
      if (!form) return;
      send.classList.remove("disabled"); form.noValidate = true;
      const note = document.createElement("div"); note.className = "text-center mb-3"; send.before(note);
      form.addEventListener("submit", (e) => {
        e.preventDefault(); e.stopImmediatePropagation(); note.replaceChildren();
        const empty = [...form.querySelectorAll("input,textarea")].find((f) => !f.value.trim()), phone = form.querySelector("#phone").value;
        later(() => {
          const p = document.createElement("p"), wrong = (t) => { p.setAttribute("role", "alert"); p.textContent = t; };
          if (broken) wrong("Something went wrong.");
          else if (confusing && (empty || !/^\d{10}$/.test(phone))) wrong("Invalid input.");
          else if (empty) wrong(`Please fill in: ${empty.labels[0].textContent}`);
          else { p.textContent = "Message sent. Thank you!"; form.reset(); }
          note.append(p);
        }, 350);
      }, true);
    },
    list: () => {
      if (broken) document.addEventListener("click", (e) => { if (e.target.closest?.(".filters a")) e.preventDefault(); });
      if (confusing) { const go = () => on(".filters a", (a) => { if (a.textContent === "Completed") a.textContent = "Archive"; }); go(); new MutationObserver(go).observe(document.body, { subtree: true, childList: true }); }
    },
  };

  // ---------- the bar ----------
  function bar() {
    const host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
    host.id = "misclick-bar";
    root.innerHTML = `<style>
      div{position:fixed;left:0;right:0;bottom:0;z-index:2147483646;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:14px 24px;background:#ebe6de;color:#12131c;border-top:1px solid #12131c;box-shadow:inset 0 5px #0a18e6;padding-top:18px;font:16px/1.4 Arial,Helvetica,sans-serif}
      p{margin:0;flex:1 1 320px;font-weight:600}
      button{font:15px/1 Arial,Helvetica,sans-serif;padding:11px 15px;border:1px solid #12131c;border-radius:0;box-shadow:inset 1px 1px #fff,inset -1px -1px #8f887c;background:#ebe6de;color:#12131c;cursor:pointer}
      button:hover{background:#fff}.main,.main:hover{background:#0a18e6;color:#fff;box-shadow:none} button:focus-visible{outline:2px dotted #12131c;outline-offset:2px}
      </style><div role="region" aria-label="Test"><p></p></div>`;
    const box = root.querySelector("div"), text = root.querySelector("p");
    const buttons = (list) => { box.querySelectorAll("button").forEach((b) => b.remove()); for (const [label, fn, cls] of list) { const b = document.createElement("button"); b.textContent = label; b.className = cls || ""; b.onclick = () => fn(b); box.append(b); } };
    text.textContent = now.text;
    const ask = (answer) => {
      const t = Date.now(); // the task ends here, not when they answer
      document.querySelectorAll("body > *:not(#misclick-bar)").forEach((n) => (n.inert = true));
      text.textContent = "Did you get stuck at any point?";
      buttons([["No", "no"], ["A little", "little"], ["Yes", "yes"]].map(([label, felt]) => [label, async () => {
        buttons([]); text.textContent = "Saving";
        try { const r = await tell({ type: "label", t, answer, felt }); if (!r.ok) throw 0; }
        catch { text.textContent = "Couldn’t save. Check your connection, then try again."; return buttons([["Try again", () => ask(answer)]]); }
        window.misclick?.stop();
        study.i += 1; study.going = study.told = false;
        sessionStorage.misclickStudy = JSON.stringify(study); sessionStorage.removeItem("misclick");
        location.href = "/try";
      }]));
    };
    buttons([["I’m stuck", (b) => { tell({ type: "stuck" }); b.textContent = "Noted"; setTimeout(() => (b.textContent = "I’m stuck"), 2000); }], ["Give up", () => ask("gaveup")], ["Done", () => ask("finished"), "main"]]);
    document.body.append(host);
    document.body.style.paddingBottom = box.offsetHeight + "px";
  }
  document.addEventListener("DOMContentLoaded", () => { SETUP[now.task]?.(); if (!study.quiet) bar(); }); // quiet: an AI visitor, which has no task bar
})();
