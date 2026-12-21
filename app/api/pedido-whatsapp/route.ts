import { pedidoNuevo } from "@/lib/validaciones";
import { permitir, ipDe } from "@/lib/rate-limit";
import { json, demasiadosIntentos } from "@/lib/respuestas";
import { crearPedido, leerConfiguracion, leerPedidoPorCodigo } from "@/lib/pedidos";
import { armarMensajeWhatsapp, enlaceWhatsapp } from "@/lib/whatsapp";
import { env, integraciones } from "@/lib/env";

/** Pedido por WhatsApp: reserva 24 horas y devuelve el enlace wa.me con el mensaje prearmado (Parte 1, 9.2). */
export async function POST(req: Request) {
  if (!permitir(`whatsapp:${ipDe(req)}`, 10, 60_000)) return demasiadosIntentos();
  if (!integraciones.supabaseServidor()) return json({ error: "La tienda todavía no está configurada." }, 503);
  const conf = await leerConfiguracion();
  if (!conf.whatsapp_numero) return json({ error: "El pedido por WhatsApp todavía no está disponible." }, 503);

  const cuerpo = pedidoNuevo.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return json({ error: cuerpo.error.issues[0]?.message ?? "Datos inválidos" }, 400);

  const r = await crearPedido("whatsapp", cuerpo.data.items, cuerpo.data.cliente, cuerpo.data.clave);
  if (!r.ok) return json({ error: r.mensaje, codigo: r.codigo, detalle: r.detalle }, r.codigo === "sin_stock" || r.codigo === "producto_no_disponible" ? 409 : 400);

  const pedido = await leerPedidoPorCodigo(r.pedido.codigo);
  if (!pedido) return json({ error: "No se pudo leer el pedido." }, 500);
  const mensaje = armarMensajeWhatsapp({
    codigo: pedido.codigo_publico,
    items: pedido.order_items.map((i) => ({ nombre: i.nombre_snapshot, talle: i.talle_snapshot, cantidad: i.cantidad, precioUnitarioCentavos: i.precio_unitario_centavos })),
    totalCentavos: pedido.total_centavos,
    nombre: pedido.cliente_nombre,
    telefono: pedido.cliente_telefono,
    notas: pedido.notas,
    urlSeguimiento: `${env.siteUrl}/pedido/${pedido.codigo_publico}`,
  });
  return json({ codigo: pedido.codigo_publico, enlace: enlaceWhatsapp(conf.whatsapp_numero, mensaje) });
}
