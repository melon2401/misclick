// Turns the friend test's raw events into finished tasks with a known answer, and scores them.
(function (root) {
  function sessions(batches) {
    const by = new Map();
    for (const b of batches) { const s = by.get(b.visitor) || { visitor: b.visitor, site: b.site, events: [] }; by.set(b.visitor, s); s.events.push(...b.events); }
    const out = [];
    for (const s of by.values()) {
      const task = s.events.find((e) => e.type === "task"), label = s.events.find((e) => e.type === "label"), page = s.events.find((e) => e.type === "page");
      if (!task || !label || !page) continue;
      s.events = s.events.filter((e) => e.t <= label.t).sort((a, b) => a.t - b.t);
      const said = s.events.find((e) => e.type === "stuck");
      out.push({ ...s, task: task.task, person: task.person, broken: task.broken, version: task.version || (task.broken ? "broken" : "works"), sim: !!task.sim, start: page.t, end: label.t, said: said ? said.t : 0,
        // "A little" is too vague to teach or grade with, unless they gave up or pressed the button.
        stuck: label.answer === "gaveup" || label.felt === "yes" || !!said ? true : label.felt === "no" ? false : null });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  // Plays each task through the rules, as if it were happening live.
  function judge(list, Engine, unsure) {
    const shared = {};
    return list.map((s) => {
      const e = new Engine((shared[s.site] ||= { norms: {}, trust: {} }));
      let alarm = 0, i = 0;
      for (let t = s.start; ; t = Math.min(t + 1000, s.end)) {
        while (i < s.events.length && s.events[i].t <= t) { const ev = s.events[i++]; e.handle(ev); if (!alarm && e.score >= unsure) alarm = ev.t; }
        e.tick(t); if (!alarm && e.score >= unsure) alarm = t;
        if (t >= s.end) break;
      }
      return { session: s, alarm, reasons: e.visits.flatMap((v) => v.reasons.map((r) => r.text)) };
    });
  }
  function tally(results) {
    const r = { caught: 0, stuck: 0, falseAlarms: 0, fine: 0, early: [] };
    for (const { session: s, alarm } of results) {
      if (s.stuck === null) continue;
      if (s.stuck) { r.stuck++; if (alarm) { r.caught++; r.early.push((s.end - alarm) / 1000); } } else { r.fine++; if (alarm) r.falseAlarms++; }
    }
    r.balanced = ((r.stuck ? r.caught / r.stuck : 0) + (r.fine ? 1 - r.falseAlarms / r.fine : 0)) / 2;
    r.early.sort((a, b) => a - b); r.lead = r.early.length ? r.early[r.early.length >> 1] : 0;
    return r;
  }
  root.MisclickSessions = { sessions, judge, tally };
  if (typeof module !== "undefined") module.exports = root.MisclickSessions;
})(typeof self !== "undefined" ? self : globalThis);
