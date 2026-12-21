export function json(datos: unknown, status = 200) {
  return Response.json(datos, { status, headers: { "Cache-Control": "no-store" } });
}
export function demasiadosIntentos() {
  return json({ error: "Demasiados intentos. Esperá un minuto y probá de nuevo." }, 429);
}
