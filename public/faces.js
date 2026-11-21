// Pixel portraits of the AI visitors. One drawing each, four moods: ok, worried, mad, happy.
(() => {
  const HEAD = [
    "................", "................", "....kkkkkkkk....", "...kssssssssk...", "..kssssssssssk..", "..kssssssssssk..", "..kssssssssssk..", "..kssssssssssk..",
    "..kssssssssssk..", "..kssssssssssk..", "..kssssssssssk..", "...kssssssssk...", "....kkssssk.....", "...kcckssckck...", "..kcccccccccck..", "..kcccccccccck..",
  ].map((r) => r.replace("....kkssssk.....", "....kksssskk....").replace("...kcckssckck...", "...kccksskcck..."));
  // Each look is drawn over the head: rows of 16, "." leaves what's underneath. "_" clears it.
  const LOOK = {
    hurry: { s: "#f2c39b", h: "#d9622b", c: "#0a18e6", a: "#fff", over: { 0: "......k..k..k...", 1: ".....khkkhkkhk..", 2: "...kkhhhhhhhhhk.", 3: "..khhhhhhhhhhk..", 4: "..khhhhhhhhhhhk.", 5: "..khhshshsshhk..", 6: "..aaaaaaaaaaaa.." } },
    careful: { s: "#8d5a3c", h: "#2a1c18", c: "#ffd43b", a: "#fff", glasses: 1, over: { 1: ".....kkkkkk.....", 2: "...kkhhhhhhkk...", 3: "..khhhhhhhhhhk..", 4: ".khhhhhhhhhhhhk.", 5: ".khhhsssssshhhk.", 6: ".khh........hhk.", 7: ".khh........hhk.", 8: ".khh........hhk.", 9: ".khh........hhk.", 10: ".khh........hhk.", 11: ".khhh......hhhk.", 12: "..kkk......kkk.." } },
    new: { s: "#f6d3b4", h: "#6b4a2c", c: "#8fc6f5", a: "#ffd43b", over: { 0: ".......kk.......", 1: ".....kkaakk.....", 2: "....kaaaaaak....", 3: "...kaaaaaaaak...", 4: "..kaaaaaaaaaak..", 5: ".kkkkkkkkkkkkkk.", 6: "..khh......hhk..", 7: "..kh........hk.." } },
    phone: { s: "#c98b62", h: "#1d1b2b", c: "#f0a08a", a: "#e8e4dc", over: { 0: "....kkkkkkkk....", 1: "...kaaaaaaaak...", 2: "..kahhhhhhhhak..", 3: "..khhhhhhhhhhk..", 4: "..khhhhhhhhhhk..", 5: "..khhhhsssshhk..", 6: ".kkh........kkk.", 7: "kak..........kak", 8: "kak..........kak", 9: ".kk..........kk." } },
    zoomed: { s: "#f2cfb5", h: "#dcdad6", c: "#9d86c9", a: "#fff", glasses: 2, over: { 0: "......kkkk......", 1: ".....khhhhk.....", 2: "...kkhhhhhhkk...", 3: "..khhhhhhhhhhk..", 4: "..khhhhhhhhhhk..", 5: "..khhsssssshhk..", 6: "..kh........hk.." } },
    keyboard: { s: "#e6ab80", h: "#4a3020", c: "#3f7d5c", a: "#d9622b", over: { 1: "....kkkkkkkk....", 2: "...kaaaaaaaak...", 3: "..kaaaaaaaaaak..", 4: "..kaaaaaaaaaak..", 5: "..kkkkkkkkkkkk..", 9: "..kh........hk..", 10: "..khh......hhk..", 11: "...khhhhhhhhk...", 12: "....khhhhhhk...." } },
    wary: { s: "#e8bd97", h: "#565b70", c: "#565b70", a: "#fff", over: { 0: ".....kkkkkk.....", 1: "...kkhhhhhhkk...", 2: "..khhhhhhhhhhk..", 3: ".khhhhhhhhhhhhk.", 4: ".khhhkkkkkkhhhk.", 5: ".khhkssssssKhhk.".replace("K", "k"), 6: ".khhs......shhk.", 7: ".khh........hhk.", 8: ".khh........hhk.", 9: ".khh........hhk.", 10: ".khh........hhk.", 11: ".khhk......khhk.", 12: "..khhkkkkkkhhk.." } },
    compare: { s: "#a86f4a", h: "#2a1c18", c: "#ebe6de", a: "#ef86ac", over: { 1: "....kkkkkkkk....", 2: "...khhhhaaaak...", 3: "..khhhhhaaaaak..", 4: ".khhhhhhaaaaaak.", 5: ".khhhhssssaaaak.", 6: ".khh........aak.", 7: ".khh........aak.", 8: ".khh........aak.", 9: ".khh........aak.", 10: ".kkk........kkk." } },
  };
  const INK = "#12131c", MOOD = { // [x, y] pixels
    ok: { k: [[5, 7], [5, 8], [10, 7], [10, 8], [7, 10], [8, 10]] },
    worried: { k: [[5, 8], [10, 8], [5, 6], [4, 7], [10, 6], [11, 7], [7, 10], [8, 10], [6, 11], [9, 10]] },
    mad: { k: [[4, 6], [5, 7], [6, 7], [11, 6], [10, 7], [9, 7], [5, 8], [10, 8], [7, 10], [8, 10], [6, 11], [9, 11]], r: [[4, 9], [11, 9]] },
    happy: { k: [[4, 8], [5, 7], [6, 8], [9, 8], [10, 7], [11, 8], [6, 10], [7, 11], [8, 11], [9, 10]], w: [[7, 10], [8, 10]], r: [[4, 9], [11, 9]] },
  };
  const GLASSES = [[4, 6], [5, 6], [6, 6], [3, 7], [7, 7], [3, 8], [7, 8], [4, 9], [5, 9], [6, 9], [9, 6], [10, 6], [11, 6], [8, 7], [12, 7], [8, 8], [12, 8], [9, 9], [10, 9], [11, 9]];
  window.misclickFace = (id, mood = "ok") => {
    const L = LOOK[id] || LOOK.new, g = HEAD.map((r, y) => { const o = L.over[y]; return o ? [...r].map((c, x) => (o[x] === "." ? c : o[x])) : [...r]; }), m = MOOD[mood];
    const color = { k: INK, s: L.s, h: L.h, c: L.c, a: L.a, r: "#e8746a", w: "#fff" }, dots = {};
    g.forEach((r, y) => r.forEach((c, x) => { if (color[c]) dots[x + "," + y] = color[c]; }));
    if (L.glasses) { for (const [x, y] of GLASSES) dots[x + "," + y] = L.glasses === 2 ? "#7a4a9e" : INK; for (const x of [4, 5, 6, 9, 10, 11]) for (const y of [7, 8]) dots[x + "," + y] = "#fff"; }
    for (const [c, list] of Object.entries(m)) for (const [x, y] of list) dots[x + "," + (L.glasses && c === "k" && y < 9 ? Math.max(7, y) : y)] = color[c];
    const n = document.createElementNS("http://www.w3.org/2000/svg", "svg"); n.setAttribute("viewBox", "0 0 16 16"); n.setAttribute("class", "face " + mood); n.setAttribute("aria-hidden", "true"); n.setAttribute("shape-rendering", "crispEdges");
    for (const [at, fill] of Object.entries(dots)) { const [x, y] = at.split(","), r = document.createElementNS("http://www.w3.org/2000/svg", "rect"); for (const [k, v] of Object.entries({ x, y, width: 1.02, height: 1.02, fill })) r.setAttribute(k, v); n.append(r); }
    return n;
  };
})();
