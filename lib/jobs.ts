import { timingSafeEqual } from "node:crypto";

/** Las rutas programadas solo aceptan la cabecera Authorization: Bearer CRON_SECRET. */
export function autorizadoJob(req: Request, secreto: string | undefined): boolean {
  if (!secreto || secreto.length < 16) return false;
  const recibido = req.headers.get("authorization") ?? "";
  const esperado = `Bearer ${secreto}`;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
