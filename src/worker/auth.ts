import { Hono, type Context, type MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { SignJWT, jwtVerify } from "jose";
import type { Env } from "./env";
import { comprobarConLimite, limpiarLimites, textoEspera } from "./limites";
import { cerrarSesion, huellaClave, limpiarSesiones, sesionCerrada } from "./sesiones";

// Inicio de sesión propio: usuario + contraseña comprobados en el Worker.
// Las contraseñas viven como secretos de Cloudflare (nunca en el código):
//   ADMIN_PASSWORD  → usuario "admin" (puede publicar y modificar datos)
//   APP_PASSWORD    → usuario "visitor" (solo consulta)
//   SESSION_SECRET  → firma la cookie de sesión

export type Role = "admin" | "viewer";
export interface AuthUser { username: string; role: Role }
export type AppEnv = { Bindings: Env; Variables: { user: AuthUser } };

const COOKIE = "trackerz_session";
const SESSION_DAYS = 7;

function secretKey(env: Env) {
  if (!env.SESSION_SECRET) throw new Error("Falta el secreto SESSION_SECRET.");
  return new TextEncoder().encode(env.SESSION_SECRET);
}

// Compara sin filtrar por tiempo cuántos caracteres coinciden.
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(ha), vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

type Sesion = AuthUser & { jti: string; vence: number };

async function readSession(c: Context<AppEnv>): Promise<Sesion | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, secretKey(c.env), { algorithms: ["HS256"] }));
  } catch {
    return null;
  }
  const { sub, role, jti, exp } = payload;
  if (typeof sub !== "string" || (role !== "admin" && role !== "viewer") || !jti || !exp) return null;
  if (payload.clave !== await huellaClave(c.env, role)) return null;
  if (await sesionCerrada(c.env.DB, jti)) return null;
  return { username: sub, role, jti, vence: exp };
}

const datosUsuario = ({ username, role }: AuthUser): AuthUser => ({ username, role });

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await readSession(c);
  if (!user) return c.json({ error: "Sesión no iniciada o vencida." }, 401);
  c.set("user", datosUsuario(user));
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await readSession(c);
  if (!user) return c.json({ error: "Sesión no iniciada o vencida." }, 401);
  if (user.role !== "admin") return c.json({ error: "Solo el administrador puede hacer esto." }, 403);
  c.set("user", datosUsuario(user));
  await next();
};

/** Único usuario de consulta (personal que no es admin). */
const VIEWER_USER = "visitor";

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/login", async (c) => {
  const { username, password } = await c.req.json().catch(() => ({} as any));
  const name = String(username ?? "").trim();
  const pass = String(password ?? "");
  if (!name || !pass) return c.json({ error: "Ingrese usuario y contraseña." }, 400);
  if (!c.env.ADMIN_PASSWORD || !c.env.APP_PASSWORD) {
    return c.json({ error: "El servidor no tiene configuradas las contraseñas." }, 500);
  }

  const cuenta = name.toLowerCase();
  const role: Role | null = cuenta === "admin" ? "admin" : cuenta === VIEWER_USER ? "viewer" : null;
  const { ok, espera } = await comprobarConLimite(c, role ? cuenta : "otro", async () =>
    !!role && safeEqual(pass, role === "admin" ? c.env.ADMIN_PASSWORD : c.env.APP_PASSWORD));
  if (espera) return c.json({ error: textoEspera(espera) }, 429, { "Retry-After": String(espera) });
  if (!ok || !role) return c.json({ error: "Usuario o contraseña incorrectos." }, 401);
  c.executionCtx.waitUntil(Promise.all([limpiarLimites(c.env.DB), limpiarSesiones(c.env.DB)]).catch((e) => console.error("limpieza al entrar:", e)));

  const token = await new SignJWT({ role, clave: await huellaClave(c.env, role) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(cuenta) // siempre en minúsculas: «VISITOR» y «visitor» son el mismo usuario
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secretKey(c.env));
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return c.json({ username: cuenta, role });
});

authRoutes.get("/me", async (c) => {
  const user = await readSession(c);
  if (!user) return c.json({ error: "Sin sesión." }, 401);
  return c.json(datosUsuario(user));
});

authRoutes.post("/logout", async (c) => {
  const s = await readSession(c);
  if (s) await cerrarSesion(c.env.DB, s.jti, s.vence);
  deleteCookie(c, COOKIE, { path: "/", secure: true });
  return c.json({ ok: true });
});

/** Contraseña del admin pedida otra vez (publicar, reportes de IA), con el mismo tope de intentos que el inicio de sesión. */
export const confirmarAdmin = (c: Context<AppEnv>, password: unknown) =>
  comprobarConLimite(c, "admin", () => safeEqual(String(password ?? ""), c.env.ADMIN_PASSWORD));

// Segunda confirmación que pide la app antes de publicar en la nube.
authRoutes.post("/verify-admin", requireAdmin, async (c) => {
  const { password } = await c.req.json().catch(() => ({} as any));
  const { ok, espera } = await confirmarAdmin(c, password);
  if (espera) return c.json({ error: textoEspera(espera) }, 429, { "Retry-After": String(espera) });
  // 403 (no 401): la sesión sigue válida, solo la contraseña es incorrecta
  if (!ok) return c.json({ error: "Contraseña incorrecta" }, 403);
  return c.json({ ok: true });
});
