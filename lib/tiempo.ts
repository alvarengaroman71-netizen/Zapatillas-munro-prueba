/** Minutos que faltan hasta una fecha (negativo si ya pasó). */
export function minutosHasta(iso: string): number {
  return Math.round((new Date(iso).getTime() - Date.now()) / 60000);
}
