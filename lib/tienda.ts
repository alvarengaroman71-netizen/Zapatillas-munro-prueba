import "server-only";
import { clientePublico } from "@/lib/supabase/servidor";
import { integraciones } from "@/lib/env";

export type ProductoCatalogo = {
  id: string; slug: string; nombre: string; modelo: string | null; colorway: string | null; descripcion: string;
  destacado: boolean; situacion_origen: string; creado_en: string; marca: string | null; marca_slug: string | null;
  categoria: string; categoria_slug: string; precio_venta_centavos: number | null; imagen_principal: string | null;
  imagen_alt: string | null; disponible_total: number; talles_con_stock: string[];
};

export type Filtros = { q?: string; categoria?: string; marca?: string; talle?: string; min?: number; max?: number; orden?: string };

export function tiendaConfigurada() {
  return integraciones.supabase();
}

/** Catálogo público: solo productos publicables (la vista respeta RLS de anon). */
export async function buscarProductos(f: Filtros = {}, limite = 60): Promise<ProductoCatalogo[]> {
  return (await buscarPagina(f, 1, limite)).productos;
}

/** Una página del catálogo público y el total de resultados. */
export async function buscarPagina(f: Filtros = {}, pagina = 1, porPagina = 48): Promise<{ productos: ProductoCatalogo[]; total: number }> {
  if (!tiendaConfigurada()) return { productos: [], total: 0 };
  const desde = (Math.max(1, pagina) - 1) * porPagina;
  let consulta = clientePublico().from("vista_catalogo").select("*", { count: "exact" }).range(desde, desde + porPagina - 1);
  if (f.q) {
    const t = f.q.replace(/[%,()]/g, " ").trim().slice(0, 60);
    if (t) consulta = consulta.or(`nombre.ilike.%${t}%,modelo.ilike.%${t}%,marca.ilike.%${t}%,colorway.ilike.%${t}%`);
  }
  if (f.categoria) consulta = consulta.eq("categoria_slug", f.categoria);
  if (f.marca) consulta = consulta.eq("marca_slug", f.marca);
  if (f.talle) consulta = consulta.contains("talles_con_stock", [f.talle]);
  if (f.min !== undefined) consulta = consulta.gte("precio_venta_centavos", f.min);
  if (f.max !== undefined) consulta = consulta.lte("precio_venta_centavos", f.max);
  switch (f.orden) {
    case "precio_asc": consulta = consulta.order("precio_venta_centavos", { ascending: true, nullsFirst: false }); break;
    case "precio_desc": consulta = consulta.order("precio_venta_centavos", { ascending: false, nullsFirst: false }); break;
    case "nuevos": consulta = consulta.order("creado_en", { ascending: false }); break;
    default: consulta = consulta.order("destacado", { ascending: false }).order("creado_en", { ascending: false });
  }
  // Desempate estable para que las páginas no repitan ni salteen zapatillas.
  consulta = consulta.order("id", { ascending: true });
  const { data, error, count } = await consulta;
  if (error) {
    console.error("catálogo:", error.message);
    return { productos: [], total: 0 };
  }
  return { productos: (data ?? []) as ProductoCatalogo[], total: count ?? (data ?? []).length };
}

export async function listasFiltros() {
  if (!tiendaConfigurada()) return { categorias: [], marcas: [], talles: [] };
  const sb = clientePublico();
  const [c, m, t, v] = await Promise.all([
    sb.from("categories").select("nombre, slug").order("orden"),
    sb.from("brands").select("nombre, slug").order("nombre"),
    sb.from("sizes").select("codigo, sistema, orden").order("orden"),
    sb.from("vista_secciones").select("slug"),
  ]);
  // Solo las secciones con zapatillas a la vista. Si no se pudo leer, se muestran todas.
  const conZapatillas = v.error ? null : new Set((v.data ?? []).map((x) => x.slug as string));
  return {
    categorias: ((c.data ?? []) as { nombre: string; slug: string }[]).filter((x) => !conZapatillas || conZapatillas.has(x.slug)),
    marcas: (m.data ?? []) as { nombre: string; slug: string }[],
    talles: (t.data ?? []) as { codigo: string; sistema: string }[],
  };
}

export async function productoPorSlug(slug: string) {
  if (!tiendaConfigurada()) return null;
  const sb = clientePublico();
  const { data: p } = await sb.from("vista_catalogo").select("*").eq("slug", slug).maybeSingle();
  if (!p) return null;
  // Otros colores del mismo modelo, en la misma sección y marca: cada color es su propio producto.
  let hermanosQ = sb.from("vista_catalogo").select("slug, nombre, colorway").eq("categoria_slug", p.categoria_slug).eq("modelo", p.modelo ?? "").not("colorway", "is", null).order("colorway").limit(24);
  hermanosQ = p.marca_slug ? hermanosQ.eq("marca_slug", p.marca_slug) : hermanosQ.is("marca_slug", null);
  const [imgs, vars, hermanosR] = await Promise.all([
    sb.from("product_images").select("storage_path, alt_text, orden, es_principal").eq("product_id", p.id).order("es_principal", { ascending: false }).order("orden"),
    sb.from("product_variants").select("id, stock_disponible, sizes(codigo, orden)").eq("product_id", p.id),
    p.modelo ? hermanosQ : Promise.resolve({ data: [] }),
  ]);
  // El botón muestra lo que distingue a cada uno (color y versión), sin repetir marca y modelo.
  const prefijos = [p.marca && p.modelo ? `${p.marca} ${p.modelo} ` : null, p.modelo ? `${p.modelo} ` : null].filter(Boolean) as string[];
  const colores = ((hermanosR.data ?? []) as { slug: string; nombre: string; colorway: string }[]).map((h) => {
    const pref = prefijos.find((x) => h.nombre.toLowerCase().startsWith(x.toLowerCase()));
    return { slug: h.slug, etiqueta: pref ? h.nombre.slice(pref.length).trim() || h.colorway : h.colorway };
  }).sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es"));
  const variantes = ((vars.data ?? []) as unknown as { id: string; stock_disponible: number; sizes: { codigo: string; orden: number } }[])
    .sort((a, b) => a.sizes.orden - b.sizes.orden)
    .map((v) => ({ id: v.id, talle: v.sizes.codigo, disponible: v.stock_disponible }));
  return {
    producto: p as ProductoCatalogo, imagenes: (imgs.data ?? []) as { storage_path: string; alt_text: string }[], variantes,
    colores: colores.length > 1 ? colores : [],
  };
}

export async function configuracionPublica() {
  if (!tiendaConfigurada()) return null;
  const { data } = await clientePublico().from("configuracion")
    .select("nombre_tienda, whatsapp_numero, compra_web_habilitada, texto_envios, texto_privacidad, texto_terminos, texto_garantia, reserva_web_minutos, reserva_whatsapp_horas")
    .eq("id", 1).single();
  return data as {
    nombre_tienda: string; whatsapp_numero: string | null; compra_web_habilitada: boolean; texto_envios: string;
    texto_privacidad: string | null; texto_terminos: string | null; texto_garantia: string | null;
    reserva_web_minutos: number; reserva_whatsapp_horas: number;
  } | null;
}
