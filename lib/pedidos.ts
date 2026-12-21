import "server-only";
import { clienteServicio } from "@/lib/supabase/servidor";
import { codigoError, mensajeError } from "@/lib/errores";

export type PedidoCreado = { pedido_id: string; codigo: string; total_centavos: number; expira_en: string; estado: string; repetido: boolean };

export type ItemPedido = { variante_id: string; cantidad: number };

/** Crea el pedido con su reserva en una sola transacción de la base (crear_pedido_con_reserva). */
export async function crearPedido(
  canal: "web" | "whatsapp",
  items: ItemPedido[],
  cliente: { nombre: string; telefono: string; email?: string; notas?: string },
  clave: string,
): Promise<{ ok: true; pedido: PedidoCreado } | { ok: false; codigo: string | null; mensaje: string; detalle?: string }> {
  const sb = clienteServicio();
  const { data, error } = await sb.rpc("crear_pedido_con_reserva", {
    p_canal: canal,
    p_items: items,
    p_cliente: { nombre: cliente.nombre, telefono: cliente.telefono, email: cliente.email || null, notas: cliente.notas || null },
    p_clave_idempotencia: clave,
  });
  if (error) return { ok: false, codigo: codigoError(error), mensaje: mensajeError(error), detalle: error.details ?? undefined };
  return { ok: true, pedido: data as PedidoCreado };
}

export type PedidoPublico = {
  id: string; codigo_publico: string; estado: string; canal: string; total_centavos: number; cliente_nombre: string;
  cliente_email: string | null; cliente_telefono: string; notas: string | null; creado_en: string; expira_en: string;
  order_items: { variant_id: string; nombre_snapshot: string; talle_snapshot: string; precio_unitario_centavos: number; cantidad: number }[];
};

/** Lee un pedido por su código público (solo servidor). Nunca devuelve costos. */
export async function leerPedidoPorCodigo(codigo: string): Promise<PedidoPublico | null> {
  const sb = clienteServicio();
  const { data } = await sb.from("orders")
    .select("id, codigo_publico, estado, canal, total_centavos, cliente_nombre, cliente_email, cliente_telefono, notas, creado_en, expira_en, order_items(variant_id, nombre_snapshot, talle_snapshot, precio_unitario_centavos, cantidad)")
    .eq("codigo_publico", codigo).maybeSingle();
  return (data as PedidoPublico | null) ?? null;
}

export async function leerConfiguracion() {
  const sb = clienteServicio();
  const { data } = await sb.from("configuracion").select("*").eq("id", 1).single();
  return data as {
    nombre_tienda: string; whatsapp_numero: string | null; compra_web_habilitada: boolean; texto_envios: string;
    reserva_web_minutos: number; reserva_whatsapp_horas: number;
  };
}
