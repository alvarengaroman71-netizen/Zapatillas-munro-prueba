import Link from "next/link";
import Image from "next/image";
import { urlFoto } from "@/lib/supabase/storage";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { SITUACIONES_ORIGEN } from "@/lib/estados";
import { Mensaje } from "@/components/admin/Mensaje";
import { MarcarTodas, ContadorMarcadas } from "@/components/admin/EdicionMasiva";
import { accionMasiva, papelParaMarcadas, verificarMarcadas } from "@/app/admin/acciones";
import { TIPOS_DOCUMENTO_TEXTO } from "@/lib/estados";
import { TIPOS_DOCUMENTO } from "@/lib/validaciones";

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
  const owner = s.rol === "owner";
  const [{ data: secciones }, { data: talles }, { data: papeles }] = await Promise.all([
    sb.from("categories").select("id, nombre").order("orden"),
    sb.from("sizes").select("id, codigo, sistema").order("orden"),
    owner
      ? sb.from("product_documents").select("id, nombre_original, tipo, estado_revision, products(nombre)").neq("estado_revision", "rechazado").order("subido_en", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  type Papel = { id: string; nombre_original: string; tipo: string; estado_revision: string; products: { nombre: string } | null };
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
  const volver = enlace(pagina);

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
        <form id="masivo" action={accionMasiva} className="space-y-3">
        <input type="hidden" name="volver" value={volver} />
        <fieldset className="sticky top-0 z-10 space-y-3 rounded-md border border-linea bg-papel p-3 shadow-sm">
          <legend className="sr-only">Cambiar varias a la vez</legend>
          <p className="text-sm font-semibold"><ContadorMarcadas formId="masivo" /></p>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div className="flex items-end gap-2">
              <label className="text-sm">Precio $<input name="precio" inputMode="decimal" placeholder="89.990" className="campo mt-1 w-32" /></label>
              <button name="accion" value="precio" className="boton-chico">Poner precio</button>
            </div>
            <div className="flex items-end gap-2">
              <label className="text-sm">Talle<select name="talle" className="campo mt-1 w-28" defaultValue="">
                <option value="">Elegí</option>
                {(talles ?? []).map((t) => <option key={t.id} value={t.id}>{t.codigo}{t.sistema && t.sistema !== "AR" ? ` ${t.sistema}` : ""}</option>)}
              </select></label>
              <label className="text-sm">Pares<input name="cantidad" type="number" min={1} max={1000} placeholder="1" className="campo mt-1 w-20" /></label>
              <button name="accion" value="stock" className="boton-chico">Sumar stock</button>
            </div>
            <div className="flex items-end gap-2">
              <button name="accion" value="publicar" className="boton-chico">Publicar</button>
              <button name="accion" value="ocultar" className="boton-chico">Ocultar</button>
            </div>
          </div>
          {owner && (
            <details className="border-t border-linea pt-3">
              <summary className="cursor-pointer text-sm font-semibold">Papel de origen por tanda</summary>
              <div className="mt-3 space-y-4 text-sm">
                <p className="text-gris">1. Subí un papel (o elegí uno ya cargado) para las marcadas. 2. Aprobalo una vez en la ficha que se abre. 3. Volvé, marcá las mismas y verificá el origen. 4. Publicalas.</p>
                <div className="flex flex-wrap items-end gap-2">
                  <label>Tipo de papel<select name="tipo" className="campo mt-1 w-56" defaultValue="">
                    <option value="">Elegí</option>
                    {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{TIPOS_DOCUMENTO_TEXTO[t] ?? t}</option>)}
                  </select></label>
                  <label>Archivo<input type="file" name="archivo" accept="application/pdf,image/jpeg,image/png,image/webp" className="campo mt-1 w-64" /></label>
                  <span className="pb-2 text-gris">o</span>
                  <label>Papel ya cargado<select name="papel" className="campo mt-1 w-64" defaultValue="">
                    <option value="">Ninguno</option>
                    {((papeles ?? []) as unknown as Papel[]).map((d) => (
                      <option key={d.id} value={d.id}>{d.estado_revision === "aprobado" ? "Aprobado" : "Sin revisar"} · {d.nombre_original}{d.products ? ` (${d.products.nombre})` : ""}</option>
                    ))}
                  </select></label>
                  <button formAction={papelParaMarcadas} className="boton-chico">Usar para las marcadas</button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label>Verificar origen como<select name="situacion" className="campo mt-1 w-56" defaultValue="">
                    <option value="">Elegí</option>
                    <option value="marca_verificada">Marca verificada</option>
                    <option value="generico_legitimo">Genérico legítimo</option>
                  </select></label>
                  <button formAction={verificarMarcadas} className="boton-chico">Verificar las marcadas</button>
                </div>
              </div>
            </details>
          )}
        </fieldset>
        <div className="overflow-x-auto border border-linea bg-papel">
          <table className="w-full text-left text-sm">
            <thead className="bg-humo text-xs uppercase"><tr><th className="p-2"><MarcarTodas formId="masivo" /></th><th className="p-2">Foto</th><th className="p-2">Producto</th><th className="p-2">Precio</th><th className="p-2">Stock</th><th className="p-2">Origen</th><th className="p-2">En tienda</th></tr></thead>
            <tbody>
              {filas.map((p) => {
                const precio = [...p.product_prices].sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
                const stock = p.product_variants.reduce((a, v) => a + v.stock_disponible, 0);
                const foto = urlFoto((p.product_images.find((i) => i.es_principal) ?? p.product_images[0])?.storage_path);
                return (
                  <tr key={p.id} className="border-t border-linea">
                    <td className="p-2"><input type="checkbox" name="ids" value={p.id} aria-label={`Marcar ${p.nombre}`} className="h-5 w-5 accent-tinta" /></td>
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
        </form>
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
