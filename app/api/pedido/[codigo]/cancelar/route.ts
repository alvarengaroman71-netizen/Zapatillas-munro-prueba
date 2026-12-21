import { codigoPedido } from "@/lib/validaciones";
import { permitir, ipDe } from "@/lib/rate-limit";
import { json, demasiadosIntentos } from "@/lib/respuestas";
import { clienteServicio } from "@/lib/supabase/servidor";
import { mensajeError } from "@/lib/errores";

/** El cliente cancela su pedido pendiente desde el enlace de seguimiento (9.1). */
export async function POST(req: Request, ctx: { params: Promise<{ codigo: string }> }) {
  if (!permitir(`cancelar:${ipDe(req)}`, 10, 60_000)) return demasiadosIntentos();
  const { codigo } = await ctx.params;
  if (!codigoPedido.safeParse(codigo).success) return json({ error: "Código inválido" }, 400);
  const { data, error } = await clienteServicio().rpc("cancelar_pedido_publico", { p_codigo: codigo });
  if (error) return json({ error: mensajeError(error) }, 400);
  return json({ estado: data });
}
