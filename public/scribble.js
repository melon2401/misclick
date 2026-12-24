// Draws the line for one page visit. It runs straight when things go well and
// ties itself into a knot as the score rises. Same seed, same knot.
(function (root) {
  const Y = 33, POINTS = 110;

  function random(seed) { // mulberry32
    let a = seed * 2654435761 >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  const cache = new Map();
  function knot(seed) {
    if (cache.has(seed)) return cache.get(seed);
    const r = random(seed), pts = [];
    let angle = -Math.PI / 2, tilt = r() * 3, size = 9;
    for (let i = 0; i < POINTS; i++) {
      if (i % 11 === 0) { tilt += 0.6 + r() * 1.2; size = 10 + (i / POINTS) * 24 + r() * 10; }
      angle += (Math.PI * 2) / 11;
      const a = Math.cos(angle) * size, b = Math.sin(angle) * size * (0.55 + r() * 0.12);
      pts.push([a * Math.cos(tilt) - b * Math.sin(tilt), a * Math.sin(tilt) + b * Math.cos(tilt)]);
    }
    cache.set(seed, pts);
    return pts;
  }

  // Smooth curve through points (Catmull-Rom as beziers).
  function curve(p) {
    if (p.length < 2) return "";
    const f = (n) => n.toFixed(1);
    let d = `M${f(p[0][0])} ${f(p[0][1])}`;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
    }
    return d;
  }

  // One page visit, drawn left to right. peak is 0-100; hot is the part drawn past hotFrom.
  function draw({ seed, peak, width, hotFrom, live }) {
    const r = random(seed + 77), cx = Math.min(46, width / 2), wave = () => Y + (r() - 0.5) * 7;
    const count = (s) => Math.round((Math.max(0, s - 8) / 92) * POINTS * 0.6);
    const n = count(peak), pts = [[0, Y], [10, wave()]];
    pts.push(...(n ? knot(seed).slice(0, n).map(([x, y]) => [cx + y * 0.62, Y + x * 0.62]) : [[cx, wave()]]));
    const before = pts.length;
    if (!live) pts.push([Math.max(width - 22, cx + 34), wave()], [width, Y]);
    const split = n > count(hotFrom) ? 2 + count(hotFrom) : pts.length;
    return {
      calm: curve(pts.slice(0, split + 1)),
      hot: split < before ? curve(pts.slice(split, before)) : "",
      tail: !live && split < before ? curve(pts.slice(before - 1)) : "",
      end: pts[before - 1],
    };
  }
  root.MisclickScribble = { draw, knot, curve, HEIGHT: Y * 2 };
})(typeof self !== "undefined" ? self : globalThis);
