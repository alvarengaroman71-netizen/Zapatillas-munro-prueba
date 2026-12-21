import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { ESTADOS_PEDIDO, ESTADOS_PAGO } from "@/lib/estados";
import { Mensaje, Seccion } from "@/components/admin/Mensaje";
import { accionPedido } from "../../../acciones";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));

export default async function DetallePedido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const s = (await sesionPanel())!;
  const opera = s.rol === "owner" || s.rol === "ventas";
  const sb = await clienteSesion();
  const { data: o } = await sb.from("orders").select("*, order_items(*), reservas(estado, cantidad, expira_en, variant_id)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: pagos } = s.rol === "owner" ? await sb.from("payments").select("referencia_externa, estado, monto_centavos, es_tardio, resolucion_tardia, anomalia, creado_en").eq("order_id", id) : { data: [] };
  const pendiente = o.estado === "pendiente_pago" || o.estado === "pendiente_confirmacion";
  const siguiente = o.estado === "pagado" || o.estado === "a_coordinar" ? "preparando" : o.estado === "preparando" ? "enviado" : o.estado === "enviado" ? "entregado" : null;
  const tel = String(o.cliente_telefono).replace(/\D/g, "");

  return (
    <>
      <Link href="/admin/pedidos" className="text-sm underline">← Pedidos</Link>
      <h1 className="titulo">{o.codigo_publico}</h1>
      <Mensaje sp={sp} />
      <Seccion titulo="Estado">
        <p className="text-xl font-black uppercase">{ESTADOS_PEDIDO[o.estado]?.texto}</p>
        <p className="text-sm text-gris">{o.canal === "web" ? "Compra web" : "Pedido por WhatsApp"} · creado {fecha(o.creado_en)}{pendiente ? ` · vence ${fecha(o.expira_en)}` : ""}</p>
        {o.canal === "whatsapp" && o.estado === "pendiente_confirmacion" && (
          <p className="aviso">El sistema no puede saber si el cliente envió el mensaje. Escribile por WhatsApp y después confirmá o cancelá. Si no hacés nada, vence solo.</p>
        )}
        {o.estado === "requiere_revision" && s.rol === "owner" && <p className="aviso">Pago que llegó tarde: resolvelo en <Link href="/admin/pagos" className="underline">Pagos para revisar</Link>.</p>}
        {opera && (
          <div className="flex flex-wrap gap-2">
            {o.canal === "whatsapp" && o.estado === "pendiente_confirmacion" && (
              <form action={accionPedido}><input type="hidden" name="pedido" value={id} /><button name="accion" value="confirmar" className="boton" data-confirmar="¿Confirmar la venta? Se descuenta el stock.">Confirmar venta</button></form>
            )}
            {pendiente && (
              <form action={accionPedido} className="flex gap-1"><input type="hidden" name="pedido" value={id} />
                <input name="motivo" required minLength={3} placeholder="Motivo de cancelación" className="campo" aria-label="Motivo" />
                <button name="accion" value="cancelar" className="boton-claro" data-confirmar="¿Cancelar el pedido? Se libera la reserva.">Cancelar</button>
              </form>
            )}
            {siguiente && (
              <form action={accionPedido}><input type="hidden" name="pedido" value={id} /><button name="accion" value={siguiente} className="boton">Marcar como {ESTADOS_PEDIDO[siguiente].texto.toLowerCase()}</button></form>
            )}
          </div>
        )}
      </Seccion>
      <Seccion titulo="Cliente">
        <p>{o.cliente_nombre}</p>
        <p><a className="underline" href={`https://wa.me/${tel}`} target="_blank" rel="noopener">{o.cliente_telefono} (abrir WhatsApp)</a></p>
        {o.cliente_email && <p>{o.cliente_email}</p>}
        {o.notas && <p className="aviso">Nota del cliente: {o.notas}</p>}
      </Seccion>
      <Seccion titulo="Productos">
        <ul className="divide-y divide-linea">
          {(o.order_items as { id: string; cantidad: number; nombre_snapshot: string; talle_snapshot: string; precio_unitario_centavos: number }[]).map((i) => (
            <li key={i.id} className="flex justify-between py-2 text-sm"><span>{i.cantidad} × {i.nombre_snapshot} · talle {i.talle_snapshot}</span><span>{formatearPrecio(i.precio_unitario_centavos * i.cantidad)}</span></li>
          ))}
          <li className="flex justify-between py-2 font-black"><span>Total</span><span>{formatearPrecio(o.total_centavos)}</span></li>
        </ul>
      </Seccion>
      {s.rol === "owner" && (pagos ?? []).length > 0 && (
        <Seccion titulo="Pagos de Mercado Pago">
          <ul className="space-y-1 text-sm">{(pagos ?? []).map((p) => (
            <li key={p.referencia_externa}>Operación {p.referencia_externa} · {ESTADOS_PAGO[p.estado]} · {formatearPrecio(p.monto_centavos)}{p.es_tardio ? ` · tardío (${p.resolucion_tardia})` : ""}{p.anomalia !== "ninguna" ? ` · ${p.anomalia}` : ""}</li>
          ))}</ul>
        </Seccion>
      )}
      {opera && (
        <Seccion titulo="Notas internas">
          <form action={accionPedido} className="space-y-2">
            <input type="hidden" name="pedido" value={id} />
            <textarea name="nota" rows={3} maxLength={2000} defaultValue={o.notas_internas ?? ""} className="campo" aria-label="Notas internas" />
            <button name="accion" value="nota" className="boton-claro">Guardar nota</button>
          </form>
        </Seccion>
      )}
    </>
  );
}
