import Link from "next/link";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { SITUACIONES_ORIGEN } from "@/lib/estados";
import { Mensaje } from "@/components/admin/Mensaje";

type Fila = {
  id: string; nombre: string; slug: string; activo: boolean; archivado: boolean; situacion_origen: string;
  categories: { nombre: string } | null; brands: { nombre: string } | null;
  product_prices: { precio_venta_centavos: number; vigente_desde: string }[];
  product_variants: { stock_disponible: number; stock_reservado: number }[];
};

export default async function Productos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  const sb = await clienteSesion();
  let q = sb.from("products")
    .select("id, nombre, slug, activo, archivado, situacion_origen, categories(nombre), brands(nombre), product_prices(precio_venta_centavos, vigente_desde), product_variants(stock_disponible, stock_reservado)")
    .order("actualizado_en", { ascending: false }).limit(200);
  if (sp.situacion) q = q.eq("situacion_origen", sp.situacion);
  if (sp.ver === "archivados") q = q.eq("archivado", true); else q = q.eq("archivado", false);
  if (sp.q) q = q.ilike("nombre", `%${sp.q.replace(/[%,()]/g, " ").slice(0, 60)}%`);
  const { data } = await q;
  const filas = (data ?? []) as unknown as Fila[];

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
      {filas.length === 0 ? <p className="aviso">No hay productos todavía.</p> : (
        <div className="overflow-x-auto border border-linea bg-papel">
          <table className="w-full text-left text-sm">
            <thead className="bg-humo text-xs uppercase"><tr><th className="p-2">Producto</th><th className="p-2">Precio</th><th className="p-2">Stock</th><th className="p-2">Origen</th><th className="p-2">En tienda</th></tr></thead>
            <tbody>
              {filas.map((p) => {
                const precio = [...p.product_prices].sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
                const stock = p.product_variants.reduce((a, v) => a + v.stock_disponible, 0);
                return (
                  <tr key={p.id} className="border-t border-linea">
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
    </>
  );
}
