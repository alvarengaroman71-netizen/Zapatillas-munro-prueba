import Link from "next/link";
import Image from "next/image";
import { urlFoto } from "@/lib/supabase/storage";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { SITUACIONES_ORIGEN } from "@/lib/estados";
import { Mensaje } from "@/components/admin/Mensaje";

type Fila = {
  id: string; nombre: string; slug: string; activo: boolean; archivado: boolean; situacion_origen: string;
  categories: { nombre: string } | null; brands: { nombre: string } | null;
  product_prices: { precio_venta_centavos: number; vigente_desde: string }[];
  product_variants: { stock_disponible: number; stock_reservado: number }[];
  product_images: { storage_path: string; es_principal: boolean }[];
};

const POR_PAGINA = 60;

export default async function Productos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  const sb = await clienteSesion();
  const pagina = Math.max(1, Math.min(1000, Number.parseInt(sp.pagina ?? "1", 10) || 1));
  const { data: secciones } = await sb.from("categories").select("id, nombre").order("orden");
  let q = sb.from("products")
    .select("id, nombre, slug, activo, archivado, situacion_origen, categories(nombre), brands(nombre), product_prices(precio_venta_centavos, vigente_desde), product_variants(stock_disponible, stock_reservado), product_images(storage_path, es_principal)", { count: "exact" })
    .order("actualizado_en", { ascending: false }).order("nombre")
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  if (sp.situacion) q = q.eq("situacion_origen", sp.situacion);
  if (sp.seccion && /^[0-9a-f-]{36}$/.test(sp.seccion)) q = q.eq("category_id", sp.seccion);
  if (sp.ver === "archivados") q = q.eq("archivado", true); else q = q.eq("archivado", false);
  if (sp.q) q = q.ilike("nombre", `%${sp.q.replace(/[%,()]/g, " ").slice(0, 60)}%`);
  const { data, count } = await q;
  const filas = (data ?? []) as unknown as Fila[];
  const total = count ?? filas.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const enlace = (n: number) => {
    const u = new URLSearchParams();
    for (const k of ["q", "situacion", "ver", "seccion"] as const) if (sp[k]) u.set(k, sp[k]!);
    u.set("pagina", String(n));
    return `/admin/productos?${u.toString()}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="titulo">Productos</h1>
        {s.rol === "owner" && (
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/productos/importar" className="boton-chico">Importar fotos</Link>
            <Link href="/admin/productos/nuevo" className="boton">Nuevo producto</Link>
          </div>
        )}
      </div>
      <Mensaje sp={sp} />
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Buscar por nombre" className="campo max-w-xs" />
        <select name="seccion" defaultValue={sp.seccion ?? ""} className="campo max-w-xs">
          <option value="">Todas las secciones</option>
          {(secciones ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <select name="situacion" defaultValue={sp.situacion ?? ""} className="campo max-w-xs">
          <option value="">Toda situación de origen</option>
          {Object.entries(SITUACIONES_ORIGEN).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}
        </select>
        <select name="ver" defaultValue={sp.ver ?? ""} className="campo max-w-xs">
          <option value="">Vigentes</option>
          <option value="archivados">Archivados</option>
        </select>
        <button className="boton-claro">Filtrar</button>
      </form>
      <p className="text-sm text-gris">{total} productos{paginas > 1 ? ` · página ${pagina} de ${paginas}` : ""}</p>
      {filas.length === 0 ? <p className="aviso">No hay productos todavía.</p> : (
        <div className="overflow-x-auto border border-linea bg-papel">
          <table className="w-full text-left text-sm">
            <thead className="bg-humo text-xs uppercase"><tr><th className="p-2">Foto</th><th className="p-2">Producto</th><th className="p-2">Precio</th><th className="p-2">Stock</th><th className="p-2">Origen</th><th className="p-2">En tienda</th></tr></thead>
            <tbody>
              {filas.map((p) => {
                const precio = [...p.product_prices].sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
                const stock = p.product_variants.reduce((a, v) => a + v.stock_disponible, 0);
                const foto = urlFoto((p.product_images.find((i) => i.es_principal) ?? p.product_images[0])?.storage_path);
                return (
                  <tr key={p.id} className="border-t border-linea">
                    <td className="p-2">{foto ? <Link href={`/admin/productos/${p.id}`}><Image src={foto} alt={p.nombre} width={64} height={64} className="h-16 w-16 object-cover" /></Link> : <span className="text-xs text-gris">Sin foto</span>}</td>
                    <td className="p-2"><Link href={`/admin/productos/${p.id}`} className="font-bold underline">{p.nombre}</Link><br /><span className="text-xs text-gris">{p.brands?.nombre ?? "Genérico"} · {p.categories?.nombre}</span></td>
                    <td className="p-2">{precio ? formatearPrecio(precio.precio_venta_centavos) : <span className="text-alerta">Sin precio</span>}</td>
                    <td className="p-2">{stock}</td>
                    <td className="p-2">{SITUACIONES_ORIGEN[p.situacion_origen]?.texto}</td>
                    <td className="p-2">{p.activo ? "Publicado" : "Oculto"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {paginas > 1 && (
        <nav className="flex gap-2">
          {pagina > 1 && <Link href={enlace(pagina - 1)} className="boton-claro">Anterior</Link>}
          {pagina < paginas && <Link href={enlace(pagina + 1)} className="boton-claro">Siguiente</Link>}
        </nav>
      )}
    </>
  );
}
