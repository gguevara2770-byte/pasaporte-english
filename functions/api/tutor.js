// Tutor IA de Pasaporte English (Cloudflare Pages Functions).
// Usa Gemini con TU clave gratuita de Google AI Studio, guardada en Cloudflare como GEMINI_API_KEY (nunca en el código).
// Opcional: GEMINI_MODEL y MENSAJES_DIA (tope diario por persona, por defecto 150).
import { ENV, setEnv, kvStore } from "../_lib.js";

// La app es gratuita. Solo hay un tope diario por persona para proteger el costo de la IA (configurable en Cloudflare con MENSAJES_DIA).
const FREE_MSGS = () => Number(ENV.MENSAJES_DIA || 150);
const FREE_OPENS = 60;   // conversaciones nuevas por día y persona
async function userFromToken(s, token) {
  if (!/^[0-9a-f]{48}$/.test(String(token || ""))) return null;
  const sess = await s.get("s/" + token, { type: "json" });
  if (!sess || sess.exp < Date.now()) return null;
  const user = await s.get(sess.key, { type: "json" });
  if (user && user.pwChanged && (sess.at || 0) < user.pwChanged) return null;   // contraseña cambiada después de abrir la sesión
  return user ? { key: sess.key, user } : null;
}

const JSON_HINT = '\n\nReply with ONLY a JSON object, no other text, with exactly this shape: {"reply": "...", "reply_es": "...", "feedback": {"ok": true, "corrected": "...", "why_es": "..."}, "ideas": [{"en": "...", "es": "..."}, {"en": "...", "es": "..."}]}';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PROVIDER_USED = "";
const PROVIDER = () => "gemini";
const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Tutor-Provider": PROVIDER() } });

let DATA = null;
async function loadData(req) {
  if (DATA) return DATA;
  const res = await fetch(new URL("/data/tutor.json", req.url));
  if (!res.ok) throw new Error("No se pudo leer data/tutor.json: " + res.status);
  DATA = await res.json();
  return DATA;
}

class InvalidRequest extends Error {}
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : ""));

function buildPrompt(D, body) {
  if (!body || typeof body !== "object") throw new InvalidRequest("body");
  const level = Object.prototype.hasOwnProperty.call(D.levels, body.level) ? body.level : "A1";
  if (body.mode === "corregir") {
    const text = String(body.text ?? "").trim().slice(0, 300), task = String(body.task ?? "").slice(0, 200), topic = String(body.topic ?? "").slice(0, 80);
    if (!text) throw new InvalidRequest("text");
    const system = `You are a warm, precise English teacher for Spanish speakers from Peru. Student level: ${level}. The student is practicing the lesson "${topic}" and wrote ONE sentence for this task (in Spanish): "${task}".
Check grammar, spelling, punctuation, word choice and whether the sentence fulfills the task. Be encouraging but honest; ignore tiny style preferences.
Fill the JSON like this: reply = one short encouraging sentence in simple English; reply_es = its Spanish translation; feedback.ok = true only if the sentence is correct, natural and fulfills the task; feedback.corrected = the corrected sentence (identical to the student's if it is already correct); feedback.why_es = in Spanish, at most 3 short sentences explaining each mistake and the rule (or what they did well); ideas = exactly 2 other natural sentences for the same task, each with its Spanish translation.`;
    return { system, messages: [{ role: "user", content: "Student sentence: " + text }], correction: true };
  }
  if (body.mode === "respuesta") {
    // Respuesta del alumno (hablada o escrita) a una pregunta de «Responde en voz alta».
    const text = String(body.text ?? "").trim().slice(0, 1000), question = String(body.question ?? "").slice(0, 200), model = String(body.model ?? "").slice(0, 400);
    if (!text) throw new InvalidRequest("text");
    const spoken = body.spoken === true;
    const system = `You are a warm, precise English teacher for Spanish speakers from Peru. Student level: ${level}. The student answered this conversation question: "${question}". Example of a good answer (only a reference, the student talks about their own life): "${model}".
${spoken ? "The answer was SPOKEN and transcribed by speech recognition, so it has no punctuation or capital letters and may contain recognition errors: do NOT count missing punctuation or capitalization as mistakes, and if a word is clearly a recognition error, just fix it silently." : "The answer was WRITTEN by the student."}
Check grammar, word choice, prepositions (for example: work at/for a company, in a city), verb tenses and whether the answer really answers the question. Be encouraging but honest; ignore tiny style preferences.
Fill the JSON like this: reply = one short encouraging sentence in simple English; reply_es = its Spanish translation; feedback.ok = true only if the answer is grammatically correct, natural and answers the question; feedback.corrected = the student's full answer corrected, with proper punctuation, keeping the student's own ideas and personal information; feedback.why_es = in Spanish, at most 4 short sentences explaining the main mistakes and the rule behind each one (or what they did well); ideas = exactly 2 extra natural sentences the student could add to make the answer longer and richer, each with its Spanish translation.`;
    return { system: system + '\n\nReply with ONLY a JSON object: {"reply": "...", "reply_es": "...", "feedback": {"ok": true, "corrected": "...", "why_es": "..."}, "ideas": [{"en": "...", "es": "..."}, {"en": "...", "es": "..."}]}', messages: [{ role: "user", content: "Student answer: " + text }], correction: true };
  }
  if (body.mode === "redaccion") {
    const text = String(body.text ?? "").trim().slice(0, 1500), task = String(body.task ?? "").slice(0, 300), topic = String(body.topic ?? "").slice(0, 160), min = Number(body.min) || 40;
    if (!text) throw new InvalidRequest("text");
    const system = `You are an English examiner for Spanish speakers from Peru, grading a short written text in a final exam. Student level: ${level}. Grammar topics of this module: ${topic}. Task: "${task}" (minimum ${min} words).
Grade from 0 to 3: 3 = fulfills the task, enough words, uses the module's grammar, only minor mistakes; 2 = fulfills the task with several mistakes; 1 = too short, off-topic or many mistakes; 0 = empty, not English or copied text.
Fill the JSON: score = integer 0-3; reply = one short encouraging sentence in English; reply_es = its Spanish translation; feedback.ok = true only if there are no important mistakes; feedback.corrected = the full corrected text; feedback.why_es = in Spanish, max 4 short sentences explaining the grade and the main mistakes; ideas = exactly 2 tips to improve, each with "en" and "es".`;
    return { system: system + '\n\nReply with ONLY a JSON object: {"score": 0, "reply": "...", "reply_es": "...", "feedback": {"ok": true, "corrected": "...", "why_es": "..."}, "ideas": [{"en": "...", "es": "..."}, {"en": "...", "es": "..."}]}', messages: [{ role: "user", content: "Student text:\n" + text }], correction: true };
  }
  if (body.mode === "evaluar") {
    const hist = Array.isArray(body.history) ? body.history.slice(-24) : [];
    const transcript = hist.map(m => (m.role === "user" ? "Student: " : "Tutor: ") + String(m.content ?? "").slice(0, 600)).join("\n");
    if (!hist.some(m => m.role === "user")) throw new InvalidRequest("history");
    const scene = String(body.scene ?? "").slice(0, 80);
    const system = `You are an English examiner. Evaluate ONLY the student's messages in this short written conversation (topic: "${scene}", student level: ${level}).
Grade from 0 to 4: 4 = answers fully and naturally, good range of grammar for the level, few mistakes; 3 = good communication with some mistakes; 2 = short answers or frequent mistakes; 1 = very little English or very short; 0 = no real participation.
Fill the JSON: score = integer 0-4; reply = one short sentence in English; reply_es = its Spanish translation; feedback.ok = score >= 3; feedback.corrected = the student's weakest sentence, corrected; feedback.why_es = in Spanish, max 4 short sentences explaining the grade; ideas = exactly 2 tips with "en" and "es".`;
    return { system: system + '\n\nReply with ONLY a JSON object: {"score": 0, "reply": "...", "reply_es": "...", "feedback": {"ok": true, "corrected": "...", "why_es": "..."}, "ideas": [{"en": "...", "es": "..."}, {"en": "...", "es": "..."}]}', messages: [{ role: "user", content: "Conversation:\n" + transcript }], correction: true };
  }
  let scene, character;
  if (body.topic === "custom") {
    const t = String(body.scene ?? "").trim().slice(0, 80);
    if (!t) throw new InvalidRequest("scene");
    scene = { t, goal: "Conversar en inglés sobre el tema que elegiste.", role: "a friendly conversation partner who is curious about this topic chosen by the student: " + t };
    character = D.chars.custom;
  } else {
    const topic = D.groups.flatMap(g => g.topics).find(x => x.id === body.topic);
    if (!topic) throw new InvalidRequest("topic");
    character = D.chars[topic.id] || D.chars.custom;
    if (typeof body.scene === "string") {
      // Tema libre escrito por el usuario dentro de un tema (por ejemplo, Fútbol).
      const t = body.scene.trim().slice(0, 80);
      if (!t) throw new InvalidRequest("scene");
      scene = { t, goal: "Conversar en inglés sobre el tema que elegiste.", role: fill(D.customRole || "talking with the student about this topic related to {topic}: {text}", { topic: topic.name, text: t }) };
    } else {
      scene = topic.scen[Number(body.scene)];
      if (!scene) throw new InvalidRequest("scene");
    }
  }
  const history = Array.isArray(body.history) ? body.history : [];
  if (history.length > 20) throw new InvalidRequest("history");
  const messages = [{ role: "user", content: D.start }];
  for (const m of history) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") throw new InvalidRequest("message");
    const max = m.role === "user" ? 600 : 3000;
    if (!m.content.trim() || m.content.length > max) throw new InvalidRequest("length");
    messages.push({ role: m.role, content: m.content });
  }
  if (messages[messages.length - 1].role !== "user") throw new InvalidRequest("order");
  const system = fill(D.prompt, { name: character.n, persona: character.p, role: scene.role, scene: scene.t, goal: scene.goal, level, guide: D.levels[level] });
  return { system, messages };
}

function parseReply(text) {
  const t = String(text || "").trim();
  try { return JSON.parse(t); } catch {}
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch {} }
  return null;
}

class UpstreamError extends Error { constructor(status, why) { super("upstream " + status); this.status = status; this.why = why || ""; } }
let lastWhy = "";

async function askGemini(system, messages) {
  const key = ENV.GEMINI_API_KEY;
  const models = [...new Set([ENV.GEMINI_MODEL, "gemini-2.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"].filter(Boolean))];
  const contents = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += "\n" + m.content; else contents.push({ role, parts: [{ text: m.content }] });
  }
  const body = JSON.stringify({ systemInstruction: { parts: [{ text: system.includes("Reply with ONLY a JSON object") ? system : system + JSON_HINT }] }, contents, generationConfig: { responseMimeType: "application/json" } });
  let lastStatus = 502;
  const deadline = Date.now() + 25000;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 3000) throw new UpstreamError(lastStatus === 429 ? 429 : 503, lastWhy + " · sin tiempo");
      let res;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body,
          signal: AbortSignal.timeout(Math.min(9000, left))
        });
      } catch (err) {
        lastWhy = `${model}: no respondió a tiempo`;
        console.error(lastWhy);
        lastStatus = 503; continue;
      }
      if (res.ok) {
        const d = await res.json();
        const parts = d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts;
        const finish = d.candidates && d.candidates[0] && d.candidates[0].finishReason;
        if (!parts) { if (d.promptFeedback && d.promptFeedback.blockReason) throw new UpstreamError(422, "bloqueado: " + d.promptFeedback.blockReason); lastWhy = `${model}: sin texto (${finish || "?"})`; lastStatus = 502; continue; }
        const data = parseReply(parts.map(p => p.text || "").join(""));
        if (data && typeof data.reply === "string" && data.reply.trim()) return data;
        lastWhy = `${model}: respuesta vacía o sin formato (${finish || "?"})`;
        console.error(`Gemini ${model} devolvió una respuesta vacía o sin formato; se reintenta.`);
        lastStatus = 502; continue;
      }
      lastStatus = res.status;
      lastWhy = `${model}: HTTP ${res.status}`;
      console.error(`Gemini ${model} respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
      if (res.status === 503 || res.status === 500 || res.status === 429) { await sleep(1200); continue; }  // saturado: reintenta
      break;                                                                                                  // 404 u otro: siguiente modelo
    }
    if ([400, 401, 403].includes(lastStatus)) break;                                                         // clave mal: no seguir
  }
  throw new UpstreamError(lastStatus === 429 ? 429 : 502, lastWhy);
}

let DB_ = null;
export async function onRequest(ctx) {
  setEnv(ctx.env || {});
  DB_ = ctx.env && ctx.env.DB;
  if (!DB_) return Response.json({ error: "no_db" }, { status: 503 });
  return handler(ctx.request);
}
async function handler(req) {
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  if (!ENV.GEMINI_API_KEY) {
    console.error("Falta la variable GEMINI_API_KEY en Cloudflare.");
    return reply(503, { error: "no_api_key" });
  }
  let body;
  try { body = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }

  let D, prompt;
  try {
    D = await loadData(req);
    prompt = buildPrompt(D, body);
  } catch (err) {
    if (err instanceof InvalidRequest) return reply(400, { error: "invalid_request" });
    console.error(err);
    return reply(502, { error: "server" });
  }

  // Cuenta y límite del plan gratuito
  const s = kvStore(DB_);
  const who = await userFromToken(s, body.token);
  if (!who) return reply(401, { error: "login" });
  const premium = false;   // todos tienen el mismo acceso
  const isOpen = !["corregir", "respuesta", "redaccion", "evaluar"].includes(body.mode) && (!Array.isArray(body.history) || body.history.length === 0);
  let qKey = null, q = null;
  if (!premium) {
    qKey = "q/" + who.key.slice(2) + "/" + new Date().toISOString().slice(0, 10);
    q = (await s.get(qKey, { type: "json" })) || { msgs: 0, opens: 0 };
    if (isOpen ? q.opens >= FREE_OPENS : q.msgs >= FREE_MSGS()) return reply(402, { error: "limit", limit: FREE_MSGS() });
  }

  try {
    const data = await askGemini(prompt.system, prompt.messages);
    if (!data || typeof data.reply !== "string" || !data.reply.trim()) return reply(502, { error: "bad_output", detail: "respuesta sin texto" });
    if (!premium) {
      if (isOpen) q.opens++; else q.msgs++;
      await s.setJSON(qKey, q);
      data._quedan = Math.max(0, FREE_MSGS() - q.msgs);
    }
    return reply(200, data);
  } catch (err) {
    if (err instanceof UpstreamError) return reply(err.status, { error: "upstream", detail: err.why });
    console.error(err);
    return reply(502, { error: "upstream" });
  }
}
