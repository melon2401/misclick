// The brain. Takes one visitor's events, returns a score and the reasons behind it.
// No browser code in here, so it can be tested in Node.
(function (root) {
  const { features, predict } = root.MisclickFeatures || require("./features.js");
  // Tune these. `points` is how much one sign adds to the score (0-100).
  const RULES = {
    deadClick: { points: 18 },              // clicked something clickable, page didn't react
    rageClick: { points: 45, clicks: 3, within: 2500 },
    failed:    { points: [15, 30, 35] },    // 1st, 2nd, 3rd+ error from the same button
    backForth: { points: 32, within: 90000 },
    rewrite:   { points: 22, returns: 3, deletes: 20 },
    shake:     { points: 22, normal: 6 },   // quick left-right turns of the mouse
    hunt:      { points: 24, normal: 4 },   // big up-down scroll changes
    stall:     { points: 26, normal: 20000 }, // stopped halfway through a form
    exit:      { points: 20, minScore: 25 }, // mouse heads for the tab bar while struggling
  };
  // Your own numbers, saved from the Scoring rules page, replace the ones above.
  const level = { unsure: 30, stuck: 60 };
  function useRules(saved) {
    for (const [k, v] of Object.entries(saved?.points || {})) if (RULES[k]) RULES[k].points = k === "failed" ? [v, v * 2, v * 2.3] : v;
    if (saved?.unsure) { level.unsure = saved.unsure; level.stuck = saved.unsure + (100 - saved.unsure) * 0.43; }
  }
  const HALF_LIFE = 25000; // the score halves after this long without trouble

  // Learns what is normal on one site (log-scale mean and spread).
  // Until it has seen enough, the fixed `normal` value from RULES is used.
  const MIN_SAMPLES = 12;
  function learn(norm, x) {
    const v = Math.log(Math.max(x, 1e-6));
    norm.n += 1;
    const d = v - norm.mean;
    norm.mean += d / norm.n;
    norm.m2 += d * (v - norm.mean);
  }
  function limit(norm, fallback) {
    if (!norm || norm.n < MIN_SAMPLES) return fallback;
    const sd = Math.max(Math.sqrt(norm.m2 / (norm.n - 1)), 0.35);
    // Never trips below 60% of the fixed value, however quick this site usually is.
    return Math.max(Math.exp(norm.mean + 2.3 * sd), fallback * 0.6);
  }

  const PLAIN = ["a blank area", "this spot", "a button", "a link", "a text box"];
  const q = (s) => (PLAIN.includes(s) ? s : `“${s}”`);
  const times = (n) => (n === 2 ? "twice" : `${n} times`);

  class Engine {
    // norms and trust are shared by every visitor to the same site
    constructor({ norms = {}, trust = {}, model = null } = {}) {
      this.model = model;   // from train.js. Without one, the rules above decide
      this.events = [];     // the last minute, for the model
      this.risk = 0;        // what the dashboard shows, 0-100
      this.visits = [];
      this.score = this.at = this.exitAt = this.lastActive = 0;
      this.nextId = 1;
      this.midForm = this.hidden = this.stalled = false;
      this.clicks = [];
      this.norms = norms;   // { shake, hunt, pause }
      this.trust = trust;   // per rule, moved by Right/Wrong answers
    }
    get visit() { return this.visits[this.visits.length - 1]; }

    norm(kind) { return (this.norms[kind] ||= { n: 0, mean: 0, m2: 0 }); }

    decay(t) {
      if (this.at && t > this.at) this.score *= Math.pow(0.5, (t - this.at) / HALF_LIFE);
      this.at = Math.max(this.at, t);
    }

    // Adds a sign, or strengthens it if the same thing happened again on this page.
    flag(t, rule, key, text, points, facts = {}) {
      if (!this.visit) return;
      this.decay(t);
      points *= this.trust[rule] ?? 1;
      this.score = Math.min(100, this.score + points);
      const v = this.visit;
      let r = v.reasons.find((x) => x.key === key);
      if (!r) v.reasons.push((r = { id: this.nextId++, key, answer: null }));
      else if (r.rule !== rule) r.answer = null;
      Object.assign(r, { rule, text, t, facts, score: Math.round(this.score) });
      return r;
    }

    handle(e) {
      const t = e.t;
      if (t - this.lastActive > 1000) this.tick(t - 1); // catch a pause that just ended
      this.decay(t);
      if (!["hidden", "problem", "here", "gone", "task", "stuck", "label", "helped"].includes(e.type)) this.active(t);
      const fn = this["on_" + e.type];
      if (fn) fn.call(this, e, t);
      if (this.model) { this.events.push(e); if (this.events.length > 400) this.events.splice(0, 200); }
      this.measure(t);
    }

    // The rules always give the reasons. The model, if there is one, decides how stuck someone is.
    measure(t) {
      if (this.model) {
        const p = predict(this.model, features(this.events, t)), cut = this.model.threshold;
        this.risk = p < cut ? (p / cut) * level.unsure : level.unsure + ((p - cut) / (1 - cut)) * (100 - level.unsure);
      } else this.risk = this.score;
      if (this.visit) this.visit.peak = Math.max(this.visit.peak, this.risk);
    }

    active(t) {
      if (this.lastActive && !this.hidden) {
        const gap = t - this.lastActive;
        // A pause that was flagged isn't "normal", so it isn't learned from.
        if (gap > 3000 && !this.stalled) learn(this.norm("pause"), gap);
      }
      this.stalled = false;
      if (t > this.lastActive) this.lastActive = t;
    }

    on_page(e, t) {
      const last = this.visit;
      if (last && last.url === e.url) { if (e.title) last.title = e.title; return; }
      const before = this.visits[this.visits.length - 2];
      if (last) last.end = t;
      const v = { id: this.nextId++, url: e.url, title: e.title || e.url, start: t, end: null, peak: 0, reasons: [],
        back: !!before && before.url === e.url };
      this.visits.push(v);
      this.clicks = [];
      this.midForm = false;
      const n = this.visits.length;
      const [a, b, c, d] = [n - 4, n - 3, n - 2, n - 1].map((i) => this.visits[i]);
      if (a && a.url === c.url && b.url === d.url && t - b.start < RULES.backForth.within) {
        this.flag(t, "backForth", "backForth", `Went back and forth between ${q(c.title)} and ${q(d.title)}`, RULES.backForth.points, { name: [c.title, d.title].sort().join("” and “") });
      } else {
        this.score *= 0.6; // reaching a new page is progress
      }
      v.peak = this.model ? 0 : this.score;
    }

    on_click(e, t) {
      if (e.reaction === "page") { this.clicks = this.clicks.filter((c) => c.key !== e.key); return; }
      const R = RULES.rageClick;
      this.clicks = this.clicks.filter((c) => t - c.t < R.within);
      this.clicks.push({ t, key: e.key, x: e.x, y: e.y });
      const near = this.clicks.filter((c) => c.key === e.key || Math.hypot(c.x - e.x, c.y - e.y) < 30).length;
      const key = "click:" + e.key;
      const known = this.visit && this.visit.reasons.find((r) => r.key === key);
      const total = ((known && known.facts.count) || 0) + 1;
      if (near >= R.clicks) {
        const count = Math.max(near, total);
        this.flag(t, "rageClick", key, e.disabled ? `Pressed ${q(e.label)} ${times(count)}, but it’s switched off` : `Clicked ${q(e.label)} ${times(count)} and nothing happened`,
          near === R.clicks ? R.points : 8, { count, name: e.label, off: !!e.disabled });
      } else if (e.clickable && e.reaction === "none" && !(known && known.rule === "rageClick")) {
        const text = e.disabled ? `Tried ${q(e.label)}, but it’s switched off`
          : total > 1 ? `Clicked ${q(e.label)} ${times(total)} and nothing happened`
          : `Clicked ${q(e.label)} and nothing happened`;
        this.flag(t, "deadClick", key, text, RULES.deadClick.points, { count: total, name: e.label, off: !!e.disabled });
      }
    }

    on_problem(e, t) {
      const key = "fail:" + e.after;
      const known = this.visit && this.visit.reasons.find((r) => r.key === key);
      const count = ((known && known.facts.count) || 0) + 1;
      const p = RULES.failed.points;
      const where = e.field ? `, starting with ${q(e.field)}` : "";
      this.flag(t, "failed", key,
        count === 1 ? `${q(e.after)} gave an error${where}` : `${q(e.after)} failed ${times(count)}${where}`,
        p[Math.min(count, p.length) - 1], { count, name: e.after });
    }

    on_edit(e, t) {
      this.midForm = true;
      const R = RULES.rewrite;
      if (e.returns >= R.returns || e.deletes >= R.deletes) {
        const key = "edit:" + e.field;
        if (this.visit && this.visit.reasons.some((r) => r.key === key)) return;
        this.flag(t, "rewrite", key, `Kept changing ${q(e.field)}`, R.points, { returns: e.returns, deletes: e.deletes, name: e.field });
      }
    }
    on_submit() { this.midForm = false; }

    unusual(kind, n, done, t, text) {
      const R = RULES[kind];
      const max = limit(this.norms[kind], R.normal);
      const key = kind + ":" + Math.floor(t / 15000);
      const known = this.visit && this.visit.reasons.find((r) => r.key === key);
      if (n >= max) { if (!known) this.flag(t, kind, key, text, R.points, { n, limit: +max.toFixed(1) }); }
      else if (done) learn(this.norm(kind), n);
    }
    on_shake(e, t) { this.unusual("shake", e.n, e.done, t, "Shook the mouse around"); }
    on_hunt(e, t) { this.unusual("hunt", e.n, e.done, t, "Scrolled up and down, looking for something"); }

    on_exit(e, t) {
      if (this.score < RULES.exit.minScore) return;
      if (t - this.exitAt > 10000) this.flag(t, "exit", "exit:" + t, "Mouse went up to the tab bar", RULES.exit.points);
      this.exitAt = t;
    }
    on_hidden() { this.hidden = true; }
    on_visible(e, t) { this.hidden = false; this.lastActive = t; }

    // Call about once a second, so pauses show up while they happen.
    tick(t) {
      this.decay(t);
      if (!this.hidden && !this.stalled && this.midForm && this.lastActive) {
        const gap = t - this.lastActive, max = limit(this.norms.pause, RULES.stall.normal);
        if (gap > max) {
          this.stalled = true;
          this.flag(t, "stall", "stall:" + t, `Stopped for ${Math.round(gap / 1000)} seconds halfway through a form`,
            RULES.stall.points, { seconds: Math.round(gap / 1000), limit: Math.round(max / 1000) });
        }
      }
      this.measure(t);
      return this.state(t);
    }

    state(t) {
      if (this.risk >= level.unsure && this.exitAt && t - this.exitAt < 10000) return "leaving";
      return this.risk >= level.stuck ? "stuck" : this.risk >= level.unsure ? "unsure" : "fine";
    }

    // Right/Wrong moves how much a rule counts. A wrong flag also becomes part of "normal".
    answer(id, answer) {
      for (const v of this.visits) {
        const r = v.reasons.find((x) => x.id === id);
        if (!r) continue;
        if (r.answer === answer) return null;
        r.answer = answer;
        const now = this.trust[r.rule] ?? 1;
        this.trust[r.rule] = answer === "right" ? Math.min(1.3, now * 1.08) : Math.max(0.3, now * 0.8);
        if (answer === "wrong") {
          if (r.rule === "stall") learn(this.norm("pause"), r.facts.seconds * 1000);
          else if (r.facts.n) learn(this.norm(r.rule), r.facts.n);
        }
        return r;
      }
      return null;
    }
  }

  root.MisclickEngine = { Engine, RULES, level, useRules };
  if (typeof module !== "undefined") module.exports = root.MisclickEngine;
})(typeof self !== "undefined" ? self : globalThis);
