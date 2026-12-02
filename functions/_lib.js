// Utilidades compartidas por las funciones de Cloudflare Pages.
// Almacenamiento: base de datos D1 enlazada con el nombre "DB" (Settings → Bindings en Cloudflare).
// Criptografía: Web Crypto (no necesita dependencias ni banderas de compatibilidad).

export const ENV = {};
export function setEnv(env) { for (const k in env) if (typeof env[k] === "string") ENV[k] = env[k]; }

let ready = null;
export function kvStore(db) {
  const init = () => ready || (ready = db.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)").run());
  return {
    async get(key) { await init(); const r = await db.prepare("SELECT v FROM kv WHERE k = ?1").bind(key).first(); return r ? JSON.parse(r.v) : null; },
    async setJSON(key, value) { await init(); await db.prepare("INSERT INTO kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(key, JSON.stringify(value)).run(); },
    async delete(key) { await init(); await db.prepare("DELETE FROM kv WHERE k = ?1").bind(key).run(); },
    async list({ prefix = "" } = {}) {
      await init();
      const end = prefix ? prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1) : "￿";
      const { results } = await db.prepare("SELECT k FROM kv WHERE k >= ?1 AND k < ?2").bind(prefix, end).all();
      return { blobs: (results || []).map(r => ({ key: r.k })) };
    }
  };
}

const enc = new TextEncoder();
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
export function randBytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }
export function randHex(n) { return hex(randBytes(n)); }
export async function sha256hex(str) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(str))); }
// PBKDF2-SHA256 con sal aleatoria. 30 000 iteraciones para caber en el límite de CPU del plan gratuito de Cloudflare.
export async function pbkdf2hex(pw, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 30000 }, key, 256));
}
// Comparación en tiempo constante de dos cadenas hexadecimales.
export function safeEq(a, b) {
  a = String(a || ""); b = String(b || "");
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
