// The dashboard login: one password, kept only as a scrambled hash in login.json.
const crypto = require("crypto"), fs = require("fs"), path = require("path");
const FILE = process.env.LOGIN || path.join(__dirname, "login.json"), DAYS = 14;

const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString("hex");
let saved = null;
if (process.env.MISCLICK_PASSWORD) set(process.env.MISCLICK_PASSWORD, false); // for real hosting
else try { saved = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}

function set(password, keep = true) {
  const salt = crypto.randomBytes(16).toString("hex");
  saved = { salt, hash: hash(password, salt), secret: crypto.randomBytes(32).toString("hex") };
  if (keep) fs.writeFileSync(FILE, JSON.stringify(saved), { mode: 0o600 });
}
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const sign = (s) => crypto.createHmac("sha256", saved.secret).update(s).digest("hex");

// Requests through a public link carry extra headers. Only the computer running Misclick may choose the first password.
const viaProxy = (req) => ["cf-connecting-ip", "x-forwarded-for", "x-forwarded-host", "forwarded"].some((h) => req.headers[h]);
const isLocal = (req) => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || "") && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "") && !viaProxy(req);

const from = (req) => req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "?";
const tries = new Map(); // address -> times of recent wrong passwords
function tooMany(req) {
  const cut = Date.now() - 10 * 60e3; let all = 0;
  for (const [k, v] of tries) { const left = v.filter((t) => t > cut); left.length ? tries.set(k, left) : tries.delete(k); all += left.length; }
  return (tries.get(from(req)) || []).length >= 8 || all >= 100;
}

module.exports = {
  isLocal, from,
  ready: () => !!saved,
  setup: (password) => set(password),
  check(req, password) {
    if (tooMany(req)) return "wait";
    if (same(hash(String(password), saved.salt), saved.hash)) { tries.delete(from(req)); return "ok"; }
    tries.set(from(req), [...(tries.get(from(req)) || []), Date.now()]);
    return "wrong";
  },
  cookie(req) {
    const until = String(Date.now() + DAYS * 864e5), https = req.headers["x-forwarded-proto"] === "https" || (req.headers["cf-visitor"] || "").includes("https");
    return `misclick=${until}.${sign(until)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${https ? "; Secure" : ""}`;
  },
  signedIn(req) {
    const m = (req.headers.cookie || "").match(/(?:^|;\s*)misclick=(\d+)\.([0-9a-f]{64})/);
    return !!(saved && m && +m[1] > Date.now() && same(sign(m[1]), m[2]));
  },
};
