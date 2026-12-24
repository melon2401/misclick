// Talks to the AI model. Claude if there is an API key, otherwise a free model on your own computer (Ollama).
const fs = require("fs"), path = require("path");
// Keys live in .env, which stays off GitHub.
try { for (const l of fs.readFileSync(path.join(__dirname, "../.env"), "utf8").split("\n")) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*["']?(.*?)["']?\s*$/); if (m) process.env[m[1]] ||= m[2]; } } catch {}
const E = process.env, OLLAMA = E.OLLAMA_URL || "http://127.0.0.1:11434";
const MODELS = { visitor: E.VISITOR_MODEL || "claude-haiku-5-5", fixer: E.FIXER_MODEL || "claude-sonnet-5-6" };
const PRICE = { "claude-haiku-5-5": [0.1, 0.5], "claude-sonnet-5-6": [2, 10], "claude-opus-5-6": [4, 20] }; // dollars per million tokens in, out (December 2026)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function status() {
  if (E.MISCLICK_BRAIN_DIR) return { kind: "file", name: E.MISCLICK_BRAIN_NAME || "Test", sees: false };
  if (E.ANTHROPIC_API_KEY) return { kind: "claude", name: MODELS.visitor, fixer: MODELS.fixer, sees: true };
  try {
    const { models } = await (await fetch(OLLAMA + "/api/tags", { signal: AbortSignal.timeout(1500) })).json();
    const names = models.map((m) => m.name), name = E.OLLAMA_MODEL || names[0];
    if (name) return { kind: "ollama", name, fixer: name, sees: E.OLLAMA_SEES === "1", all: names };
  } catch {}
  return { kind: "none" };
}

// Returns { answer, cost }. `image` is a JPEG buffer.
async function ask({ role, system, text, image, schema, id }) {
  const s = await status();
  if (s.kind === "none") throw new Error("No AI model is set up yet.");
  if (s.kind === "file") return byFile(s, { system, text, schema, id });
  for (let go = 0; ; go++) {
    try { return s.kind === "claude" ? await claude(MODELS[role], { system, text, image, schema }) : await ollama(s, { system, text, image, schema }); }
    catch (e) { if (go >= 3 || e.final) throw e; await wait((e.after || 2 ** go * 1500) + Math.random() * 500); }
  }
}

async function claude(model, { system, text, image, schema }) {
  const content = [...(image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.toString("base64") } }] : []), { type: "text", text }];
  const headers = { "content-type": "application/json", "x-api-key": E.ANTHROPIC_API_KEY, "anthropic-version": "2026-10-21" };
  if (E.ANTHROPIC_WORKSPACE_ID) headers["anthropic-workspace-id"] = E.ANTHROPIC_WORKSPACE_ID;
  const r = await fetch((E.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", { method: "POST", headers, signal: AbortSignal.timeout(180000),
    body: JSON.stringify({ model, max_tokens: 16000, system, messages: [{ role: "user", content }], output_config: { effort: "medium", format: { type: "json_schema", schema } } }) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(r.status === 401 ? "The API key was refused. Check ANTHROPIC_API_KEY in .env." : `The AI model said: ${b.error?.message || r.status}`);
    e.final = r.status < 500 && r.status !== 429 && r.status !== 408; e.after = Number(r.headers.get("retry-after")) * 1000 || 0; throw e;
  }
  if (b.stop_reason === "refusal") { const e = new Error("The AI model declined to continue."); e.final = true; throw e; }
  const [i, o] = PRICE[model] || [0, 0];
  const answer = JSON.parse(b.content.filter((c) => c.type === "text").pop().text); // cut-off JSON throws, and is retried
  return { answer, cost: (b.usage.input_tokens * i + b.usage.output_tokens * o) / 1e6 };
}

async function ollama(s, { system, text, image, schema }) {
  const r = await fetch(OLLAMA + "/api/chat", { method: "POST", signal: AbortSignal.timeout(300000), body: JSON.stringify({ model: s.name, stream: false, format: schema, options: { temperature: 0.4, num_ctx: 16384 },
    messages: [{ role: "system", content: system + "\nAnswer only with JSON that follows this schema: " + JSON.stringify(schema) }, { role: "user", content: text, ...(image && s.sees ? { images: [image.toString("base64")] } : {}) }] }) });
  const b = await r.json();
  if (!r.ok) throw new Error(`Ollama said: ${b.error || r.status}`);
  return { answer: JSON.parse(b.message.content), cost: 0 };
}

// For testing: writes the question to a folder and waits for someone to answer it.
async function byFile(s, q) {
  const f = path.join(E.MISCLICK_BRAIN_DIR, `${q.id || "ask"}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.writeFileSync(f + ".q.json", JSON.stringify(q));
  for (;;) { await wait(150); if (fs.existsSync(f + ".a.json")) { await wait(30); return { answer: JSON.parse(fs.readFileSync(f + ".a.json", "utf8")), cost: 0 }; } }
}
module.exports = { ask, status };
