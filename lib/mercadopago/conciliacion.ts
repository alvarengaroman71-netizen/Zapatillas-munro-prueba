import type { Pasarela } from "./pasarela";
import { procesarPagoMp, type Rpc } from "./procesar";

/** Lecturas que necesita la conciliación (con la clave de servicio, solo lectura). */
export interface DatosConciliacion {
  pagosNoFinales(): Promise<string[]>;
  pedidosRecientesSinPago(): Promise<string[]>;
  pagosInternos(ids: string[]): Promise<Map<string, { estado: string; mpFecha: string | null; resolucionTardia: string }>>;
  pagosAprobadosInternos(desde: Date): Promise<string[]>;
  reembolsosRegistrados(desde: Date): Promise<string[]>;
}

export type Diferencia = { tipo: string; mp_payment_id?: string; detalle?: string };

/**
 * Reconciliación periódica (Parte 1, 9.4.7). Aplica los estados con la misma función que el webhook.
 * No reembolsa, no cancela y no toca stock por su cuenta.
 */
export async function ejecutarConciliacion(
  tipo: "frecuente" | "completa",
  pasarela: Pasarela,
  datos: DatosConciliacion,
  rpc: Rpc,
  opciones: { diasVentana?: number; ahora?: Date } = {},
) {
  const iniciada = new Date();
  const ahora = opciones.ahora ?? new Date();
  const desde = new Date(ahora.getTime() - (opciones.diasVentana ?? 7) * 86400000);
  const diferencias: Diferencia[] = [];
  let revisados = 0;
  let error: string | null = null;

  const aplicar = async (id: string, motivo: string) => {
    const r = await procesarPagoMp(id, "conciliacion", pasarela, rpc);
    revisados += 1;
    if (!r.ok) diferencias.push({ tipo: "estado_no_mapeado", mp_payment_id: id, detalle: r.pago.estadoMp });
    else if (r.resultado === "aplicado" && motivo !== "seguimiento") diferencias.push({ tipo: motivo, mp_payment_id: id });
    else if (r.resultado === "anomalia" || r.resultado === "no_permitido") diferencias.push({ tipo: r.anomalia, mp_payment_id: id });
  };

  try {
    if (tipo === "frecuente") {
      for (const id of await datos.pagosNoFinales()) await aplicar(id, "seguimiento");
      for (const codigo of await datos.pedidosRecientesSinPago()) {
        for (const p of await pasarela.buscarPorReferencia(codigo)) await aplicar(p.id, "aviso_perdido");
      }
    } else {
      const externos = await pasarela.buscarPorRango(desde, ahora);
      const internos = await datos.pagosInternos(externos.map((p) => p.id));
      for (const p of externos) {
        const interno = internos.get(p.id);
        if (!interno) await aplicar(p.id, "pago_desconocido");
        else if (interno.estado !== p.estado || interno.mpFecha !== p.fechaActualizacion) await aplicar(p.id, "estado_atrasado");
        else revisados += 1;
      }
      const vistos = new Set(externos.map((p) => p.id));
      for (const id of await datos.pagosAprobadosInternos(desde)) {
        if (!vistos.has(id)) await aplicar(id, "cambio_en_consola");
      }
      for (const id of await datos.reembolsosRegistrados(desde)) {
        const p = await pasarela.obtenerPago(id);
        revisados += 1;
        if (p.estado !== "reembolsado") diferencias.push({ tipo: "reembolso_no_confirmado", mp_payment_id: id });
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 200) : "error";
  }

  const resultado = error ? "error" : diferencias.length ? "con_diferencias" : "ok";
  if (error) diferencias.push({ tipo: "error", detalle: error });
  const { error: errReg } = await rpc("registrar_conciliacion", {
    p_tipo: tipo,
    p_iniciada_en: iniciada.toISOString(),
    p_ventana_desde: tipo === "completa" ? desde.toISOString() : null,
    p_ventana_hasta: tipo === "completa" ? ahora.toISOString() : null,
    p_pagos_revisados: revisados,
    p_diferencias: diferencias,
    p_resultado: resultado,
  });
  if (errReg) throw new Error(errReg.message);
  return { resultado, revisados, diferencias };
}
