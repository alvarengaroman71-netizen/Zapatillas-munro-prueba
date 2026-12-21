import { pedidoWeb } from "@/lib/validaciones";
import { permitir, ipDe } from "@/lib/rate-limit";
import { json, demasiadosIntentos } from "@/lib/respuestas";
import { crearPedido, leerConfiguracion, leerPedidoPorCodigo } from "@/lib/pedidos";
import { env, integraciones } from "@/lib/env";
import { pasarelaConfigurada } from "@/lib/mercadopago/servidor";

/** Compra web: valida, reserva 30 minutos, crea el pedido y la preferencia de Mercado Pago (Parte 1, 9.1). */
export async function POST(req: Request) {
  if (!permitir(`checkout:${ipDe(req)}`, 10, 60_000)) return demasiadosIntentos();
  if (!integraciones.supabaseServidor()) return json({ error: "La tienda todavía no está configurada." }, 503);
  const pasarela = pasarelaConfigurada();
  if (!pasarela || !integraciones.mercadoPago()) {
    return json({ error: "El pago en línea todavía no está disponible. Podés pedir por WhatsApp." }, 503);
  }
  const conf = await leerConfiguracion();
  if (!conf.compra_web_habilitada) return json({ error: "El pago en línea todavía no está habilitado. Podés pedir por WhatsApp." }, 503);

  const cuerpo = pedidoWeb.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return json({ error: cuerpo.error.issues[0]?.message ?? "Datos inválidos" }, 400);

  const r = await crearPedido("web", cuerpo.data.items, cuerpo.data.cliente, cuerpo.data.clave);
  if (!r.ok) return json({ error: r.mensaje, codigo: r.codigo, detalle: r.detalle }, r.codigo === "sin_stock" || r.codigo === "producto_no_disponible" ? 409 : 400);

  const pedido = await leerPedidoPorCodigo(r.pedido.codigo);
  if (!pedido) return json({ error: "No se pudo leer el pedido." }, 500);
  try {
    const pref = await pasarela.crearPreferencia({
      codigo: pedido.codigo_publico,
      items: pedido.order_items.map((i) => ({
        id: i.variant_id, titulo: `${i.nombre_snapshot} · talle ${i.talle_snapshot}`, cantidad: i.cantidad, precioUnitarioCentavos: i.precio_unitario_centavos,
      })),
      email: pedido.cliente_email,
      expiraEn: new Date(pedido.expira_en),
      urlSitio: env.siteUrl,
    });
    return json({ codigo: pedido.codigo_publico, urlPago: pref.urlPago });
  } catch (e) {
    console.error("checkout: no se pudo crear la preferencia", (e as Error).message);
    // El pedido queda reservado: el cliente puede reintentar el pago desde el seguimiento.
    return json({ codigo: pedido.codigo_publico, urlPago: null, error: "No pudimos abrir Mercado Pago. Reintentá desde el seguimiento del pedido." }, 502);
  }
}
