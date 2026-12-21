import { env } from "@/lib/env";
import { autorizadoJob } from "@/lib/jobs";
import { json } from "@/lib/respuestas";
import { clienteServicio } from "@/lib/supabase/servidor";
import { ejecutarConciliacion } from "@/lib/mercadopago/conciliacion";
import { procesarPagoMp } from "@/lib/mercadopago/procesar";
import { datosConciliacion, pasarelaConfigurada, rpcDe } from "@/lib/mercadopago/servidor";

const MAX_INTENTOS_AVISO = 5;

/**
 * Reconciliación periódica (Parte 1, 9.4.7) y reintento de avisos con error (9.4.1, paso 4).
 * ?tipo=frecuente (cada 15 minutos) o ?tipo=completa (una vez por día).
 */
export async function GET(req: Request) {
  if (!autorizadoJob(req, env.cronSecret)) return json({ error: "no_autorizado" }, 401);
  const pasarela = pasarelaConfigurada();
  if (!pasarela) return json({ error: "mercado_pago_no_configurado" }, 503);
  const tipo = new URL(req.url).searchParams.get("tipo") === "completa" ? "completa" : "frecuente";
  const sb = clienteServicio();
  const rpc = rpcDe(sb);

  // Reintento de avisos que quedaron con error.
  const { data: pendientes } = await sb.from("mp_notificaciones")
    .select("id, mp_payment_id, intentos").eq("estado_proceso", "error").lt("intentos", MAX_INTENTOS_AVISO).limit(50);
  for (const n of pendientes ?? []) {
    if (!n.mp_payment_id) continue;
    try {
      const r = await procesarPagoMp(n.mp_payment_id as string, "conciliacion", pasarela, rpc);
      await rpc("actualizar_notificacion_mp", { p_id: n.id, p_estado: r.ok ? "procesada" : "error", p_error: r.ok ? null : `estado_no_mapeado:${r.pago.estadoMp}` });
    } catch (e) {
      await rpc("actualizar_notificacion_mp", { p_id: n.id, p_estado: "error", p_error: (e as Error).message.slice(0, 200) });
    }
  }

  try {
    const r = await ejecutarConciliacion(tipo, pasarela, datosConciliacion(sb), rpc);
    return json(r, r.resultado === "error" ? 500 : 200);
  } catch {
    return json({ error: "fallo" }, 500);
  }
}
