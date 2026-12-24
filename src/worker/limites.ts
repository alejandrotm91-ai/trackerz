import type { Context } from "hono";
import type { AppEnv } from "./auth";
import { PREF_SESION } from "./sesiones";

// Límites de uso (intentos de contraseña y consultas de IA): un contador por clave en kv_docs
// (`limite_<…>`; value = usos, updated_at = inicio de la ventana). Se cuenta antes de comprobar nada y en
// una sola sentencia, así varios intentos a la vez no se saltan el tope.
export const PREF_LIMITE = "limite_";

/** Prefijos de kv_docs con ruta propia o internos: /api/docs no los sirve ni los escribe. */
const PREFIJOS_RESERVADOS = ["pref_", "nota_campo_", PREF_LIMITE, PREF_SESION];
export const claveReservada = (key: string) => PREFIJOS_RESERVADOS.some((p) => key.toLowerCase().startsWith(p));

const MIN = 60_000;
/** Contraseñas: intentos por conexión y usuario en cada ventana (los aciertos ponen el contador a cero). */
const INTENTOS = 10, VENTANA_INTENTOS = 15 * MIN;

/** Suma un uso y dice cuántos segundos faltan si ya se pasó del tope (0 = puede seguir). */
async function usar(db: D1Database, clave: string, tope: number, ventana: number): Promise<number> {
  const ahora = Date.now(), desde = new Date(ahora - ventana).toISOString();
  const espera = (inicio: string) => Math.max(1, Math.ceil((Date.parse(inicio) + ventana - ahora) / 1000));
  const previo = await db.prepare("SELECT value, updated_at AS inicio FROM kv_docs WHERE key = ? AND updated_at > ?")
    .bind(clave, desde).first<{ value: string; inicio: string }>();
  // Ya bloqueado: no se vuelve a escribir en la base de datos
  if (previo && Number(previo.value) >= tope) return espera(previo.inicio);
  const fila = await db.prepare(
    `INSERT INTO kv_docs (key, value, updated_at) VALUES (?1, '1', ?2)
     ON CONFLICT(key) DO UPDATE SET
       value = CASE WHEN kv_docs.updated_at > ?3 THEN CAST(CAST(kv_docs.value AS INTEGER) + 1 AS TEXT) ELSE '1' END,
       updated_at = CASE WHEN kv_docs.updated_at > ?3 THEN kv_docs.updated_at ELSE excluded.updated_at END
     RETURNING value, updated_at AS inicio`
  ).bind(clave, new Date(ahora).toISOString(), desde).first<{ value: string; inicio: string }>();
  return fila && Number(fila.value) > tope ? espera(fila.inicio) : 0;
}

/** Clave del contador de contraseñas: conexión (IP; en IPv6, su red /64) y usuario, sin guardar la IP en claro. */
async function claveIntentos(c: Context<AppEnv>, usuario: string): Promise<string> {
  const ip = c.req.header("CF-Connecting-IP") || "local";
  const red = ip.includes(":") ? red64(ip) : ip;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${c.env.SESSION_SECRET}|${red}`)));
  return `${PREF_LIMITE}clave_${usuario}_${[...h.subarray(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function red64(ip: string): string {
  const [a, b = ""] = ip.split("::");
  const izq = a.split(":").filter(Boolean), der = b.split(":").filter(Boolean);
  const todo = ip.includes("::") ? [...izq, ...Array(Math.max(0, 8 - izq.length - der.length)).fill("0"), ...der] : izq;
  return todo.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(":");
}

/**
 * Comprueba una contraseña con tope de intentos. `usuario` debe ser una de las cuentas conocidas u «otro».
 * Devuelve ok, o los segundos que faltan para volver a intentarlo (espera > 0).
 */
export async function comprobarConLimite(c: Context<AppEnv>, usuario: string, comprobar: () => Promise<boolean>): Promise<{ ok: boolean; espera: number }> {
  const clave = await claveIntentos(c, usuario);
  const espera = await usar(c.env.DB, clave, INTENTOS, VENTANA_INTENTOS);
  if (espera) return { ok: false, espera };
  const ok = await comprobar();
  if (ok) await c.env.DB.prepare("DELETE FROM kv_docs WHERE key = ?").bind(clave).run();
  return { ok, espera: 0 };
}

export function textoEspera(segundos: number): string {
  const m = Math.ceil(segundos / 60);
  return `Demasiados intentos. Espera ${m} minuto${m === 1 ? "" : "s"} e inténtalo de nuevo.`;
}

/** Consultas de IA por usuario y día (la cuenta «visitor» es compartida: el tope es de todos los que la usan). */
const IA_DIA = { admin: 100, viewer: 20 } as const;
export async function limiteIA(c: Context<AppEnv>): Promise<number> {
  const { role } = c.get("user");
  return usar(c.env.DB, `${PREF_LIMITE}ia_${role}`, IA_DIA[role], 24 * 60 * MIN);
}

/** Borra los contadores vencidos (se llama al iniciar sesión, fuera de la respuesta). */
export async function limpiarLimites(db: D1Database) {
  await db.prepare("DELETE FROM kv_docs WHERE key >= ? AND key < ? AND updated_at < ?")
    .bind(PREF_LIMITE, "limite`", new Date(Date.now() - 48 * 60 * MIN).toISOString()).run();
}
