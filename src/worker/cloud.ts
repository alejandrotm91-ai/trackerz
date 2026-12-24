import { Hono } from "hono";
import { requireAuth, requireAdmin, type AppEnv } from "./auth";
import { claveReservada } from "./limites";

// Almacén en D1 para el cronograma ("master"), la matriz de personal ("personal") y el XER de
// Primavera P6 ("p6", comprimido).
// Subida: el navegador manda cada trozo por separado y al final "confirma" el plan;
// recién ahí pasa a ser el plan vigente. Se conservan los anteriores más recientes (VERSIONES en total) para poder volver a uno.
// El Worker guarda y devuelve el texto JSON tal cual: que sea JSON válido lo comprueba la base de datos al guardarlo.

const KINDS = new Set(["master", "personal", "p6"]);
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_CHUNK_CHARS = 1_800_000; // D1 acepta filas de hasta 2 MB
const VERSIONES = 3; // el plan vigente y los dos anteriores de cada tipo
const NO_JSON = "El contenido enviado no es JSON válido.";

export const cloudRoutes = new Hono<AppEnv>();

function badParams(kind: string, ...ids: string[]) {
  return !KINDS.has(kind) || ids.some((id) => !ID_RE.test(id));
}

// Plan vigente: { id, meta }
cloudRoutes.get("/:kind/active", requireAuth, async (c) => {
  const kind = c.req.param("kind");
  if (badParams(kind)) return c.json({ error: "Parámetros inválidos." }, 400);
  const row = await c.env.DB.prepare(
    "SELECT id, meta FROM cloud_plans WHERE kind = ? ORDER BY updated_at DESC LIMIT 1"
  ).bind(kind).first<{ id: string; meta: string }>();
  if (!row) return c.json({ error: "No hay datos publicados." }, 404);
  return c.body(`{"id":${JSON.stringify(row.id)},"meta":${row.meta}}`, 200, { "Content-Type": "application/json" });
});

// Versiones guardadas, de la más reciente (la vigente) a la más antigua
cloudRoutes.get("/:kind/versiones", requireAdmin, async (c) => {
  const kind = c.req.param("kind");
  if (badParams(kind)) return c.json({ error: "Parámetros inválidos." }, 400);
  const { results } = await c.env.DB.prepare(
    "SELECT id, meta, updated_at AS updatedAt FROM cloud_plans WHERE kind = ? ORDER BY updated_at DESC"
  ).bind(kind).all<{ id: string; meta: string; updatedAt: string }>();
  return c.json(results.map((r, i) => ({ id: r.id, updatedAt: r.updatedAt, vigente: i === 0, meta: JSON.parse(r.meta) })));
});

// Vuelve a poner como vigente una versión guardada (la que estaba vigente queda como anterior)
cloudRoutes.post("/:kind/:planId/restaurar", requireAdmin, async (c) => {
  const { kind, planId } = c.req.param();
  if (badParams(kind, planId)) return c.json({ error: "Parámetros inválidos." }, 400);
  const r = await c.env.DB.prepare("UPDATE cloud_plans SET updated_at = ? WHERE kind = ? AND id = ?")
    .bind(new Date().toISOString(), kind, planId).run();
  if (!r.meta.changes) return c.json({ error: "Esa versión ya no está guardada." }, 404);
  return c.json({ ok: true, planId });
});

// Todos los trozos de una sección, como lista JSON: [trozo0, trozo1, ...]
cloudRoutes.get("/:kind/:planId/:section", requireAuth, async (c) => {
  const { kind, planId, section } = c.req.param();
  if (badParams(kind, planId, section)) return c.json({ error: "Parámetros inválidos." }, 400);
  const { results } = await c.env.DB.prepare(
    "SELECT data FROM cloud_chunks WHERE plan_id = ? AND section = ? ORDER BY idx"
  ).bind(planId, section).all<{ data: string }>();
  return c.body(`[${results.map((r) => r.data).join(",")}]`, 200, { "Content-Type": "application/json" });
});

// Guarda un trozo (el cuerpo es el JSON del trozo).
cloudRoutes.put("/:kind/:planId/:section/:idx", requireAdmin, async (c) => {
  const { kind, planId, section } = c.req.param();
  const idx = Number(c.req.param("idx"));
  if (badParams(kind, planId, section) || !Number.isInteger(idx) || idx < 0) {
    return c.json({ error: "Parámetros inválidos." }, 400);
  }
  const data = await c.req.text();
  if (!data || data.length > MAX_CHUNK_CHARS) return c.json({ error: "Trozo vacío o demasiado grande." }, 413);
  const r = await c.env.DB.prepare(
    "INSERT OR REPLACE INTO cloud_chunks (kind, plan_id, section, idx, data) SELECT ?1, ?2, ?3, ?4, ?5 WHERE json_valid(?5)"
  ).bind(kind, planId, section, idx, data).run();
  if (!r.meta.changes) return c.json({ error: NO_JSON }, 400);
  return c.json({ ok: true });
});

// Confirma el plan (el cuerpo son sus metadatos, un objeto JSON) y borra los del mismo tipo que ya no se conservan.
cloudRoutes.post("/:kind/:planId/commit", requireAdmin, async (c) => {
  const { kind, planId } = c.req.param();
  if (badParams(kind, planId)) return c.json({ error: "Parámetros inválidos." }, 400);
  const meta = await c.req.text();
  if (!meta || meta.length > MAX_CHUNK_CHARS) return c.json({ error: "Metadatos vacíos o demasiado grandes." }, 413);
  const now = new Date().toISOString();
  // 1) El plan nuevo pasa a ser el vigente (una sola sentencia pequeña).
  const alta = await c.env.DB.prepare(
    "INSERT OR REPLACE INTO cloud_plans (id, kind, meta, updated_at) SELECT ?1, ?2, ?3, ?4 WHERE CASE WHEN json_valid(?3) THEN json_type(?3) = 'object' ELSE 0 END"
  ).bind(planId, kind, meta, now).run();
  if (!alta.meta.changes) return c.json({ error: NO_JSON }, 400);
  // 2) Limpieza de lo que ya no se conserva (versiones más antiguas y subidas que no se confirmaron), plan por plan y trozo por trozo (el XER son filas de ~0,9 MB): si falla, el guardado
  //    ya está hecho (el vigente es el más reciente) y lo que quede se borra en el siguiente guardado.
  const avisos: string[] = [];
  try {
    const conservar = "SELECT id FROM cloud_plans WHERE kind = ?1 ORDER BY updated_at DESC LIMIT ?2";
    const { results } = await c.env.DB.prepare(
      `SELECT plan_id, section, idx FROM cloud_chunks WHERE kind = ?1 AND plan_id NOT IN (${conservar})`
    ).bind(kind, VERSIONES).all<{ plan_id: string; section: string; idx: number }>();
    for (const r of results) {
      try {
        await c.env.DB.prepare("DELETE FROM cloud_chunks WHERE plan_id = ? AND section = ? AND idx = ?").bind(r.plan_id, r.section, r.idx).run();
      } catch (e) { avisos.push(`chunk ${r.plan_id}/${r.section}/${r.idx}: ${(e as Error).message}`); }
    }
    await c.env.DB.prepare(`DELETE FROM cloud_plans WHERE kind = ?1 AND id NOT IN (${conservar})`).bind(kind, VERSIONES).run();
  } catch (e) { avisos.push((e as Error).message); }
  if (avisos.length) console.error(`commit ${kind}/${planId}: cleanup`, avisos.join(" | "));
  return c.json({ ok: true, planId, ...(avisos.length ? { cleanup: avisos.length } : {}) });
});

// Documentos sueltos (reportes de IA).
export const docRoutes = new Hono<AppEnv>();

// Las preferencias (de cada usuario), las notas de campo y los contadores viven en la misma tabla, pero no se sirven por aquí.
docRoutes.get("/:key", requireAuth, async (c) => {
  const key = c.req.param("key");
  if (!ID_RE.test(key) || claveReservada(key)) return c.json({ error: "Clave inválida." }, 400);
  const row = await c.env.DB.prepare("SELECT value FROM kv_docs WHERE key = ?").bind(key).first<{ value: string }>();
  if (!row) return c.json({ error: "No encontrado." }, 404);
  return c.body(row.value, 200, { "Content-Type": "application/json" });
});

docRoutes.put("/:key", requireAdmin, async (c) => {
  const key = c.req.param("key");
  if (!ID_RE.test(key) || claveReservada(key)) return c.json({ error: "Clave inválida." }, 400);
  const value = await c.req.text();
  if (!value || value.length > MAX_CHUNK_CHARS) return c.json({ error: "Documento vacío o demasiado grande." }, 413);
  const r = await c.env.DB.prepare(
    "INSERT OR REPLACE INTO kv_docs (key, value, updated_at) SELECT ?1, ?2, ?3 WHERE json_valid(?2)"
  ).bind(key, value, new Date().toISOString()).run();
  if (!r.meta.changes) return c.json({ error: NO_JSON }, 400);
  return c.json({ ok: true });
});

// Preferencias de cada usuario (p. ej. las vistas guardadas de T₃): cualquiera con sesión lee y
// escribe SOLO las suyas; la clave en kv_docs lleva su nombre de usuario.
export const prefRoutes = new Hono<AppEnv>();
const MAX_PREF_CHARS = 300_000;
const clavePref = (usuario: string, key: string) => `pref_${usuario.replace(/[^A-Za-z0-9_-]/g, "_")}_${key}`;

prefRoutes.get("/:key", requireAuth, async (c) => {
  const key = c.req.param("key");
  if (!ID_RE.test(key)) return c.json({ error: "Clave inválida." }, 400);
  const row = await c.env.DB.prepare("SELECT value FROM kv_docs WHERE key = ?").bind(clavePref(c.get("user").username, key)).first<{ value: string }>();
  if (!row) return c.json({ error: "No encontrado." }, 404);
  return c.body(row.value, 200, { "Content-Type": "application/json" });
});

prefRoutes.put("/:key", requireAuth, async (c) => {
  const key = c.req.param("key");
  if (!ID_RE.test(key)) return c.json({ error: "Clave inválida." }, 400);
  const value = await c.req.text();
  if (!value || value.length > MAX_PREF_CHARS) return c.json({ error: "Preferencias vacías o demasiado grandes." }, 413);
  try { JSON.parse(value); } catch { return c.json({ error: "JSON inválido." }, 400); }
  await c.env.DB.prepare(
    "INSERT OR REPLACE INTO kv_docs (key, value, updated_at) VALUES (?, ?, ?)"
  ).bind(clavePref(c.get("user").username, key), value, new Date().toISOString()).run();
  return c.json({ ok: true });
});

// Notas de campo de M₃ (decisión del 3-dic-2026): el anotador de campo deja, sobre una partida, el status que ve en obra
// (In Progress / Completed), una cantidad y un comentario, para que el analista dé el avance que falte. Cualquiera con
// sesión crea notas (también el usuario "visitor"); el autor o el admin la borran; solo el admin la marca como atendida.
// Cada nota es una fila de kv_docs con clave nota_campo_<marca>_<aleatorio> (así varias personas escriben a la vez sin pisarse).
export const notaRoutes = new Hono<AppEnv>();
const PREF_NOTA = "nota_campo_";
const ESTADOS_NOTA = new Set(["In Progress", "Completed", "No se ejecutará"]);
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

notaRoutes.get("/", requireAuth, async (c) => {
  const r = await c.env.DB.prepare("SELECT value FROM kv_docs WHERE key >= ? AND key < ? ORDER BY key DESC LIMIT 5000").bind(PREF_NOTA, "nota_campo`").all<{ value: string }>();
  const notas = (r.results || []).map((x) => { try { return JSON.parse(x.value); } catch { return null; } }).filter(Boolean);
  return c.json(notas);
});

notaRoutes.post("/", requireAuth, async (c) => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return c.json({ error: "Nota vacía." }, 400);
  const estado = texto(b.estado, 20);
  if (!ESTADOS_NOTA.has(estado)) return c.json({ error: "Status inválido (In Progress, Completed o No se ejecutará)." }, 400);
  const clave = texto(b.clave, 200);
  if (!clave) return c.json({ error: "Falta la partida." }, 400);
  const cant = b.cantidad == null || b.cantidad === "" ? null : Number(b.cantidad);
  if (cant != null && !Number.isFinite(cant)) return c.json({ error: "Cantidad inválida." }, 400);
  const ahora = new Date().toISOString();
  const id = `${PREF_NOTA}${ahora.replace(/\D/g, "").slice(0, 17)}_${crypto.randomUUID().slice(0, 8)}`;
  const nota = {
    id, clave, estado, cantidad: cant,
    activityId: texto(b.activityId, 80), idOrig: texto(b.idOrig, 80), wbs: texto(b.wbs, 200),
    descripcion: texto(b.descripcion, 400), unidad: texto(b.unidad, 20), comentario: texto(b.comentario, 1000),
    autor: c.get("user").username, creadaEn: ahora, atendida: false, atendidaPor: "", atendidaEn: "",
  };
  await c.env.DB.prepare("INSERT INTO kv_docs (key, value, updated_at) VALUES (?, ?, ?)").bind(id, JSON.stringify(nota), ahora).run();
  return c.json(nota);
});

notaRoutes.patch("/:id", requireAdmin, async (c) => {
  const id = c.req.param("id");
  if (!id.startsWith(PREF_NOTA) || !ID_RE.test(id)) return c.json({ error: "Nota inválida." }, 400);
  const row = await c.env.DB.prepare("SELECT value FROM kv_docs WHERE key = ?").bind(id).first<{ value: string }>();
  if (!row) return c.json({ error: "No encontrada." }, 404);
  const b = await c.req.json().catch(() => ({})) as { atendida?: boolean };
  const nota = JSON.parse(row.value);
  const ahora = new Date().toISOString();
  nota.atendida = !!b.atendida;
  nota.atendidaPor = nota.atendida ? c.get("user").username : "";
  nota.atendidaEn = nota.atendida ? ahora : "";
  await c.env.DB.prepare("UPDATE kv_docs SET value = ?, updated_at = ? WHERE key = ?").bind(JSON.stringify(nota), ahora, id).run();
  return c.json(nota);
});

notaRoutes.delete("/:id", requireAuth, async (c) => {
  const id = c.req.param("id");
  if (!id.startsWith(PREF_NOTA) || !ID_RE.test(id)) return c.json({ error: "Nota inválida." }, 400);
  const row = await c.env.DB.prepare("SELECT value FROM kv_docs WHERE key = ?").bind(id).first<{ value: string }>();
  if (!row) return c.json({ ok: true });
  const u = c.get("user");
  if (u.role !== "admin" && JSON.parse(row.value).autor !== u.username) return c.json({ error: "Solo el autor o el admin pueden borrarla." }, 403);
  await c.env.DB.prepare("DELETE FROM kv_docs WHERE key = ?").bind(id).run();
  return c.json({ ok: true });
});
