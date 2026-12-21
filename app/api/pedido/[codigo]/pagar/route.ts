import { codigoPedido } from "@/lib/validaciones";
import { permitir, ipDe } from "@/lib/rate-limit";
import { json, demasiadosIntentos } from "@/lib/respuestas";
import { leerPedidoPorCodigo } from "@/lib/pedidos";
import { pasarelaConfigurada } from "@/lib/mercadopago/servidor";
import { env } from "@/lib/env";

/** Reintento de pago: nueva preferencia mientras el pedido siga pendiente y la reserva no haya vencido. */
export async function POST(req: Request, ctx: { params: Promise<{ codigo: string }> }) {
  if (!permitir(`pagar:${ipDe(req)}`, 10, 60_000)) return demasiadosIntentos();
  const { codigo } = await ctx.params;
  if (!codigoPedido.safeParse(codigo).success) return json({ error: "Código inválido" }, 400);
  const pasarela = pasarelaConfigurada();
  if (!pasarela) return json({ error: "El pago en línea no está disponible." }, 503);
  const pedido = await leerPedidoPorCodigo(codigo);
  if (!pedido || pedido.canal !== "web" || pedido.estado !== "pendiente_pago" || new Date(pedido.expira_en) <= new Date()) {
    return json({ error: "Este pedido ya no se puede pagar." }, 409);
  }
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
    return json({ urlPago: pref.urlPago });
  } catch (e) {
    console.error("pagar: no se pudo crear la preferencia", (e as Error).message);
    return json({ error: "No pudimos abrir Mercado Pago. Probá de nuevo en un momento." }, 502);
  }
}
