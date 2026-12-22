import type { MiddlewareHandler } from "hono";

/** Cabeceras de protección de las respuestas de la API. Las de los archivos de la app están en public/_headers. */
export const cabecerasSeguridad: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "same-origin");
  c.header("Strict-Transport-Security", "max-age=31536000");
  if (!c.res.headers.has("Content-Security-Policy")) c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  // Datos del proyecto: nunca en cachés compartidas
  if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "private, no-store");
};
