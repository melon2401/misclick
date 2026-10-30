// Turns the last 45 seconds of one visitor's events into numbers a model can learn from.
// Training and the live dashboard both use this file, so they always see the same thing.
(function (root) {
  const WINDOW = 45000;
  const NAMES = ["deadClicks", "sameSpot", "emptyClicks", "goodClicks", "errors", "pages", "returns", "shake", "hunt", "rewrites", "deletes", "pause", "headedOut"];
  const SAYS = { deadClicks: "clicks on buttons that do nothing", sameSpot: "clicking the same thing again and again", emptyClicks: "clicks on empty space", goodClicks: "clicks that worked", errors: "error messages",
    pages: "pages opened", returns: "going back to a page already seen", shake: "shaking the mouse", hunt: "scrolling up and down", rewrites: "going back to change a field", deletes: "deleting what was typed", pause: "long pauses", headedOut: "moving to the tab bar" };
  const PASSIVE = new Set(["here", "gone", "problem", "hidden", "task", "stuck", "label", "helped"]);

  function features(events, now) {
    const f = Object.fromEntries(NAMES.map((n) => [n, 0])), same = {}, seen = new Set();
    let last = 0, first = 0;
    for (const e of events) {
      if (e.t > now) break;
      if (e.type === "page") { if (e.t > now - WINDOW) { f.pages++; if (seen.has(e.url)) f.returns++; } seen.add(e.url); }
      if (e.t <= now - WINDOW) { if (!PASSIVE.has(e.type)) last = e.t; continue; }
      if (e.type === "click") {
        if (e.reaction === "page") f.goodClicks++;
        else { if (e.clickable) f.deadClicks++; else f.emptyClicks++; same[e.key] = (same[e.key] || 0) + 1; f.sameSpot = Math.max(f.sameSpot, same[e.key] - 1); }
      } else if (e.type === "problem") f.errors++;
      else if (e.type === "shake" || e.type === "hunt") f[e.type] = Math.max(f[e.type], e.n);
      else if (e.type === "edit") { f.rewrites = Math.max(f.rewrites, e.returns - 1); f.deletes = Math.max(f.deletes, e.deletes); }
      else if (e.type === "exit") f.headedOut++;
      if (!PASSIVE.has(e.type)) { first ||= e.t; if (last) f.pause = Math.max(f.pause, (e.t - Math.max(last, now - WINDOW)) / 1000); last = e.t; }
    }
    if (last) f.pause = Math.max(f.pause, (now - Math.max(last, now - WINDOW)) / 1000);
    return NAMES.map((n) => Math.log1p(f[n])); // the 10th click matters less than the 2nd
  }

  // How likely it is that this person is stuck, 0 to 1.
  function predict(model, x) {
    let z = model.bias;
    for (let i = 0; i < x.length; i++) z += model.weights[i] * (x[i] - model.mean[i]) / model.sd[i];
    return 1 / (1 + Math.exp(-z));
  }
  root.MisclickFeatures = { features, predict, NAMES, SAYS, WINDOW };
  if (typeof module !== "undefined") module.exports = root.MisclickFeatures;
})(typeof self !== "undefined" ? self : globalThis);
