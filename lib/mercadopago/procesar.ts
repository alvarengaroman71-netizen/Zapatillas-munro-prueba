import type { Pasarela, PagoMp } from "./pasarela";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export type ResultadoProceso =
  | { ok: true; resultado: string; efecto: string; anomalia: string; pago: PagoMp }
  | { ok: false; motivo: "estado_no_mapeado"; pago: PagoMp };

/**
 * Consulta el estado real del pago en la API oficial y lo aplica con procesar_estado_pago (9.4.2 a 9.4.5).
 * Es la única vía de cambio para el webhook, la reconciliación y la verificación previa a reactivar.
 * Nunca usa datos del cuerpo del aviso.
 */
export async function procesarPagoMp(
  idPago: string,
  origen: "webhook" | "conciliacion" | "reactivacion",
  pasarela: Pasarela,
  rpc: Rpc,
): Promise<ResultadoProceso> {
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(idPago)) throw new Error("pago_id_invalido");
  const pago = await pasarela.obtenerPago(idPago);
  if (!pago.estado) return { ok: false, motivo: "estado_no_mapeado", pago };
  const { data, error } = await rpc("procesar_estado_pago", {
    p_mp_payment_id: pago.id,
    p_referencia_pedido: pago.referenciaPedido,
    p_estado: pago.estado,
    p_mp_estado_detalle: pago.detalle,
    p_monto_centavos: pago.montoCentavos,
    p_moneda: pago.moneda,
    p_monto_reembolsado_centavos: pago.reembolsadoCentavos,
    p_mp_fecha_actualizacion: pago.fechaActualizacion,
    p_origen: origen,
  });
  if (error) throw new Error(error.message);
  const r = data as { resultado: string; efecto: string; anomalia: string };
  return { ok: true, resultado: r.resultado, efecto: r.efecto, anomalia: r.anomalia, pago };
}
