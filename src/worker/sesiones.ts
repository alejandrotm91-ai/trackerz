import type { Env } from "./env";

// Sesiones: cada cookie lleva un identificador propio (jti) y la huella de la contraseña con la que se abrió.
// Al cerrar sesión su identificador se anota en kv_docs (`sesion_<jti>`) hasta que la cookie vence, así deja de
// servir también si alguien la copió, sin cerrar las de los demás que usan la misma cuenta. Al cambiar la
// contraseña de un usuario (o SESSION_SECRET), sus sesiones abiertas dejan de valer.
export const PREF_SESION = "sesion_";
const FIN_SESION = "sesion`"; // siguiente prefijo: para buscar por rango de clave

/** Huella de la contraseña vigente de un rol (HMAC con SESSION_SECRET): no permite averiguarla. */
export async function huellaClave(env: Env, role: "admin" | "viewer"): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const f = await crypto.subtle.sign("HMAC", k, enc.encode(`clave|${role}|${role === "admin" ? env.ADMIN_PASSWORD : env.APP_PASSWORD}`));
  return [...new Uint8Array(f).subarray(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sesionCerrada(db: D1Database, jti: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS x FROM kv_docs WHERE key = ?").bind(PREF_SESION + jti).first());
}

/** Anula una sesión; `vence` = vencimiento de su cookie (segundos), desde cuando ya no hace falta la anotación. */
export async function cerrarSesion(db: D1Database, jti: string, vence: number) {
  await db.prepare("INSERT OR REPLACE INTO kv_docs (key, value, updated_at) VALUES (?, '1', ?)")
    .bind(PREF_SESION + jti, new Date(vence * 1000).toISOString()).run();
}

/** Borra las anotaciones de cookies ya vencidas (updated_at = su vencimiento). */
export async function limpiarSesiones(db: D1Database) {
  await db.prepare("DELETE FROM kv_docs WHERE key >= ? AND key < ? AND updated_at < ?")
    .bind(PREF_SESION, FIN_SESION, new Date().toISOString()).run();
}
