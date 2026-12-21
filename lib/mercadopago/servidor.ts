import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { crearPasarelaMercadoPago, type Pasarela } from "./pasarela";
import type { DatosConciliacion } from "./conciliacion";
import type { Rpc } from "./procesar";

export function pasarelaConfigurada(): Pasarela | null {
  return env.mpAccessToken ? crearPasarelaMercadoPago(env.mpAccessToken) : null;
}

export function rpcDe(sb: SupabaseClient): Rpc {
  return async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  };
}

export function datosConciliacion(sb: SupabaseClient): DatosConciliacion {
  const hace = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString();
  return {
    async pagosNoFinales() {
      const { data } = await sb.from("payments").select("referencia_externa").in("estado", ["pendiente", "en_proceso"]).gte("creado_en", hace(14));
      return (data ?? []).map((x) => x.referencia_externa as string);
    },
    async pedidosRecientesSinPago() {
      const { data } = await sb.from("orders").select("codigo_publico, payments(id)")
        .eq("canal", "web").in("estado", ["pendiente_pago", "expirado", "requiere_revision"]).gte("creado_en", hace(3));
      return (data ?? []).filter((o) => !(o.payments as unknown[] | null)?.length).map((o) => o.codigo_publico as string);
    },
    async pagosInternos(ids) {
      const mapa = new Map<string, { estado: string; mpFecha: string | null; resolucionTardia: string }>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await sb.from("payments").select("referencia_externa, estado, mp_fecha_actualizacion, resolucion_tardia")
          .in("referencia_externa", ids.slice(i, i + 100));
        for (const p of data ?? []) {
          mapa.set(p.referencia_externa as string, {
            estado: p.estado as string,
            mpFecha: p.mp_fecha_actualizacion ? new Date(p.mp_fecha_actualizacion as string).toISOString() : null,
            resolucionTardia: p.resolucion_tardia as string,
          });
        }
      }
      return mapa;
    },
    async pagosAprobadosInternos(desde) {
      const { data } = await sb.from("payments").select("referencia_externa").eq("estado", "aprobado").gte("creado_en", desde.toISOString());
      return (data ?? []).map((x) => x.referencia_externa as string);
    },
    async reembolsosRegistrados(desde) {
      const { data } = await sb.from("payments").select("referencia_externa").eq("resolucion_tardia", "reembolsado").gte("actualizado_en", desde.toISOString());
      return (data ?? []).map((x) => x.referencia_externa as string);
    },
  };
}
