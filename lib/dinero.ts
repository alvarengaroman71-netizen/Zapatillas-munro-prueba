/** Montos en centavos (enteros). Nunca se usan decimales de punto flotante para calcular. */

const formato = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatearPrecio(centavos: number | bigint | string): string {
  const c = typeof centavos === "bigint" ? centavos : BigInt(Math.trunc(Number(centavos)));
  const pesos = Number(c / 100n);
  const resto = Number(c % 100n);
  return formato.format(pesos + resto / 100);
}

/**
 * Convierte lo que escribe una persona ("12.500", "12500,50", "$ 12.500,5") a centavos.
 * Devuelve null si no es un monto válido. Usa punto para miles y coma para decimales (formato argentino).
 */
export function pesosACentavos(texto: string): number | null {
  const limpio = texto.replace(/\$|\s/g, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpio)) return null;
  const [entero, decimales = ""] = limpio.replace(/\./g, "").split(",");
  const c = BigInt(entero) * 100n + BigInt((decimales + "00").slice(0, 2));
  if (c > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(c);
}

/** Convierte un monto que informa Mercado Pago (número con hasta 2 decimales) a centavos, con aritmética entera. */
export function montoMpACentavos(monto: number | string): number {
  const s = typeof monto === "number" ? monto.toFixed(2) : monto;
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error("monto_invalido");
  const negativo = s.startsWith("-");
  const [e, d = ""] = s.replace("-", "").split(".");
  const c = Number(BigInt(e) * 100n + BigInt((d + "00").slice(0, 2)));
  return negativo ? -c : c;
}

export function centavosAMontoMp(centavos: number): number {
  return Number((BigInt(centavos) / 100n).toString()) + Number(BigInt(centavos) % 100n) / 100;
}

/** Margen en centavos y en porcentaje sobre el precio de venta. Solo para el owner. */
export function calcularMargen(precioCentavos: number, costoCentavos: number) {
  const margen = precioCentavos - costoCentavos;
  const porcentaje = precioCentavos > 0 ? Math.round((margen * 10000) / precioCentavos) / 100 : 0;
  return { margenCentavos: margen, porcentaje };
}
