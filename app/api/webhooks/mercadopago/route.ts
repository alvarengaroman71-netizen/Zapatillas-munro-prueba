import { permitir, ipDe } from "@/lib/rate-limit";
import { json } from "@/lib/respuestas";
import { env } from "@/lib/env";
import { clienteServicio } from "@/lib/supabase/servidor";
import { firmaValida } from "@/lib/mercadopago/firma";
import { procesarPagoMp } from "@/lib/mercadopago/procesar";
import { pasarelaConfigurada, rpcDe } from "@/lib/mercadopago/servidor";

/**
 * Aviso de Mercado Pago (Parte 1, 9.4.1). El aviso solo dice que algo cambió:
 * el estado se consulta en la API oficial y se aplica con procesar_estado_pago.
 * Responde éxito solo cuando el procesamiento terminó; si falla, responde error para que Mercado Pago reintente.
 */
export async function POST(req: Request) {
  if (!permitir(`webhook:${ipDe(req)}`, 300, 60_000)) return json({ error: "limite" }, 429);
  const pasarela = pasarelaConfigurada();
  if (!pasarela || !env.mpWebhookSecret || !env.supabaseServiceRoleKey) return json({ error: "no_configurado" }, 503);

  const url = new URL(req.url);
  const cuerpo = (await req.json().catch(() => ({}))) as { type?: string; data?: { id?: string | number } };
  const tipo = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? cuerpo.type ?? "desconocido";
  // La firma se calcula sobre data.id de la URL (documentación oficial; verificar antes de la etapa 4).
  const dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id");
  const idPago = dataId && /^[0-9A-Za-z_-]{1,64}$/.test(dataId) ? dataId : null;

  const valida = firmaValida({
    xSignature: req.headers.get("x-signature"),
    xRequestId: req.headers.get("x-request-id"),
    dataId,
    secreto: env.mpWebhookSecret,
  });

  const sb = clienteServicio();
  const rpc = rpcDe(sb);
  const reg = await rpc("registrar_notificacion_mp", {
    p_mp_payment_id: idPago, p_tipo: tipo, p_request_id: req.headers.get("x-request-id"), p_firma_valida: valida,
  });
  if (reg.error) return json({ error: "registro" }, 500); // Mercado Pago reintenta.
  const notificacionId = reg.data as string;

  if (!valida) {
    console.warn("webhook: firma inválida o ausente", { tipo });
    return json({ error: "firma_invalida" }, 401);
  }
  if (tipo !== "payment" || !idPago) {
    await rpc("actualizar_notificacion_mp", { p_id: notificacionId, p_estado: "descartada", p_error: `tipo ${tipo}` });
    return json({ ok: true });
  }

  try {
    const r = await procesarPagoMp(idPago, "webhook", pasarela, rpc);
    if (!r.ok) {
      await rpc("actualizar_notificacion_mp", { p_id: notificacionId, p_estado: "error", p_error: `estado_no_mapeado:${r.pago.estadoMp}` });
      return json({ ok: true });
    }
    await rpc("actualizar_notificacion_mp", { p_id: notificacionId, p_estado: "procesada", p_error: null });
    return json({ ok: true, resultado: r.resultado });
  } catch (e) {
    const mensaje = (e as Error).message.slice(0, 200);
    console.error("webhook: error al procesar", { tipo, mensaje });
    await rpc("actualizar_notificacion_mp", { p_id: notificacionId, p_estado: "error", p_error: mensaje });
    return json({ error: "procesamiento" }, 500);
  }
}
