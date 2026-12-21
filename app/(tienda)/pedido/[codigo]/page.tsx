import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { codigoPedido } from "@/lib/validaciones";
import { leerPedidoPorCodigo } from "@/lib/pedidos";
import { integraciones } from "@/lib/env";
import { formatearPrecio } from "@/lib/dinero";
import { ESTADOS_PEDIDO } from "@/lib/estados";
import { AccionesPedido } from "@/components/tienda/AccionesPedido";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seguimiento del pedido", robots: { index: false } };

/**
 * Seguimiento del pedido. Solo muestra el estado actual: volver de Mercado Pago no confirma pagos (9.4).
 * No muestra datos personales completos: solo el nombre.
 */
export default async function Seguimiento({ params, searchParams }: {
  params: Promise<{ codigo: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { codigo } = await params;
  const sp = await searchParams;
  if (!codigoPedido.safeParse(codigo).success || !integraciones.supabaseServidor()) notFound();
  const p = await leerPedidoPorCodigo(codigo);
  if (!p) notFound();
  const estado = ESTADOS_PEDIDO[p.estado] ?? { texto: p.estado, explicacion: "" };
  const vigente = new Date(p.expira_en) > new Date();
  const pendiente = p.estado === "pendiente_pago" || p.estado === "pendiente_confirmacion";
  const vence = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(p.expira_en));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-sm uppercase tracking-wide text-gris">Pedido</p>
        <h1 className="titulo">{p.codigo_publico}</h1>
      </div>
      {sp.whatsapp === "1" && p.estado === "pendiente_confirmacion" && (
        <p className="aviso">Se abrió WhatsApp con tu pedido. Si no lo enviaste, mandalo para que podamos confirmarlo. Guardá este enlace para seguir tu pedido.</p>
      )}
      <section className="tarjeta space-y-2" aria-live="polite">
        <p className="text-xl font-black uppercase">{estado.texto}</p>
        <p className="text-gris">{estado.explicacion}</p>
        {pendiente && vigente && <p className="text-sm">La reserva vence el {vence}.</p>}
      </section>
      <section>
        <h2 className="subtitulo mb-2">Detalle</h2>
        <ul className="divide-y divide-linea border border-linea">
          {p.order_items.map((i) => (
            <li key={i.variant_id} className="flex justify-between gap-3 p-3 text-sm">
              <span>{i.cantidad} × {i.nombre_snapshot} · talle {i.talle_snapshot}</span>
              <span className="font-semibold">{formatearPrecio(i.precio_unitario_centavos * i.cantidad)}</span>
            </li>
          ))}
          <li className="flex justify-between p-3 font-black"><span>Total</span><span>{formatearPrecio(p.total_centavos)}</span></li>
        </ul>
      </section>
      <AccionesPedido
        codigo={p.codigo_publico}
        puedePagar={p.canal === "web" && p.estado === "pendiente_pago" && vigente && integraciones.mercadoPago()}
        puedeCancelar={pendiente}
      />
    </div>
  );
}
