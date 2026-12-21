/**
 * Límite de intentos por clave (IP + ruta) con ventana deslizante, en memoria (8.5).
 * En Vercel cada instancia tiene su propia memoria: protege contra ráfagas, no es un límite global.
 * Para un límite global hace falta un almacén compartido (pendiente, ver docs/PENDIENTES.md).
 */
const ventanas = new Map<string, number[]>();

export function permitir(clave: string, maximo: number, ventanaMs: number, ahora = Date.now()): boolean {
  const desde = ahora - ventanaMs;
  const lista = (ventanas.get(clave) ?? []).filter((t) => t > desde);
  if (lista.length >= maximo) {
    ventanas.set(clave, lista);
    return false;
  }
  lista.push(ahora);
  ventanas.set(clave, lista);
  if (ventanas.size > 10000) {
    for (const [k, v] of ventanas) if (v.every((t) => t <= desde)) ventanas.delete(k);
  }
  return true;
}

export function ipDe(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  return (xf?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "desconocida").trim();
}

export function reiniciarLimites() {
  ventanas.clear();
}
