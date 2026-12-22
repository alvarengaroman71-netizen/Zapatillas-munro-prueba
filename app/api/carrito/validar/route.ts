import { z } from "zod";
import { permitir, ipDe } from "@/lib/rate-limit";
import { json, demasiadosIntentos } from "@/lib/respuestas";
import { clientePublico } from "@/lib/supabase/servidor";
import { integraciones } from "@/lib/env";
import { urlFoto } from "@/lib/supabase/storage";

const entrada = z.object({ variantes: z.array(z.uuid()).max(20) });

/** Devuelve precio y disponibilidad actuales de las variantes del carrito (solo lo público). */
export async function POST(req: Request) {
  if (!permitir(`carrito:${ipDe(req)}`, 60, 60_000)) return demasiadosIntentos();
  if (!integraciones.supabase()) return json({ items: [] });
  const cuerpo = entrada.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success || cuerpo.data.variantes.length === 0) return json({ items: [] });
  const sb = clientePublico();
  const { data: variantes } = await sb.from("product_variants")
    .select("id, stock_disponible, product_id, sizes(codigo)").in("id", cuerpo.data.variantes);
  const productos = [...new Set((variantes ?? []).map((v) => v.product_id as string))];
  const { data: catalogo } = productos.length
    ? await sb.from("vista_catalogo").select("id, slug, nombre, precio_venta_centavos, imagen_principal").in("id", productos)
    : { data: [] };
  const porProducto = new Map((catalogo ?? []).map((p) => [p.id as string, p]));
  const items = (variantes ?? []).flatMap((v) => {
    const p = porProducto.get(v.product_id as string);
    if (!p || p.precio_venta_centavos === null) return [];
    return [{
      variante_id: v.id, producto_id: p.id, slug: p.slug, nombre: p.nombre,
      talle: (v.sizes as unknown as { codigo: string } | null)?.codigo ?? "",
      precio_centavos: p.precio_venta_centavos, disponible: v.stock_disponible, imagen: urlFoto(p.imagen_principal as string | null),
    }];
  });
  return json({ items });
}
