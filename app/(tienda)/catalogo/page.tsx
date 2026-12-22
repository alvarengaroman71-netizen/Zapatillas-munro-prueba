import type { Metadata } from "next";
import Link from "next/link";
import { buscarProductos, listasFiltros, tiendaConfigurada } from "@/lib/tienda";
import { TarjetaProducto } from "@/components/tienda/TarjetaProducto";
import { pesosACentavos } from "@/lib/dinero";
import { FormularioFiltros } from "@/components/tienda/FormularioFiltros";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Catálogo" };

type Busqueda = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export default async function Catalogo({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const filtros = {
    q: uno(sp.q),
    categoria: uno(sp.categoria),
    marca: uno(sp.marca),
    talle: uno(sp.talle),
    min: uno(sp.min) ? pesosACentavos(uno(sp.min)!) ?? undefined : undefined,
    max: uno(sp.max) ? pesosACentavos(uno(sp.max)!) ?? undefined : undefined,
    orden: uno(sp.orden),
  };
  const [productos, listas] = await Promise.all([buscarProductos(filtros), listasFiltros()]);

  const seccion = listas.categorias.find((c) => c.slug === filtros.categoria);
  const marca = listas.marcas.find((m) => m.slug === filtros.marca);
  const titulo = seccion?.nombre ?? marca?.nombre ?? (filtros.q ? `“${filtros.q}”` : "Catálogo");
  const valores = { q: filtros.q, categoria: filtros.categoria, marca: filtros.marca, talle: filtros.talle, min: uno(sp.min), max: uno(sp.max), orden: filtros.orden };
  const cantidadFiltros = [filtros.marca, filtros.talle, filtros.min, filtros.max, filtros.orden].filter((x) => x !== undefined).length;
  const soloSeccion = !!filtros.categoria && !filtros.q && cantidadFiltros === 0;
  const sinNada = !filtros.categoria && !filtros.q && cantidadFiltros === 0;

  return (
    <div className="space-y-5">
      <h1 className="titulo">{titulo}</h1>

      <nav aria-label="Secciones" className="-mx-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin]">
        <ul className="flex w-max gap-2">
          <li>
            <Link href="/catalogo" aria-current={!filtros.categoria ? "page" : undefined} className={`inline-flex rounded-md px-3 py-1.5 text-sm font-semibold ring-1 ${!filtros.categoria ? "bg-tinta text-papel ring-tinta" : "bg-papel ring-linea hover:ring-tinta"}`}>Todo</Link>
          </li>
          {listas.categorias.map((c) => (
            <li key={c.slug}>
              <Link href={`/catalogo?categoria=${c.slug}`} aria-current={filtros.categoria === c.slug ? "page" : undefined} className={`inline-flex whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold ring-1 ${filtros.categoria === c.slug ? "bg-tinta text-papel ring-tinta" : "bg-papel ring-linea hover:ring-tinta"}`}>{c.nombre}</Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
        <aside>
          <details className="rounded-md bg-papel ring-1 ring-linea lg:hidden" open={cantidadFiltros > 0 ? true : undefined}>
            <summary className="cursor-pointer select-none px-4 py-3 font-semibold">Filtrar y ordenar{cantidadFiltros > 0 ? ` (${cantidadFiltros})` : ""}</summary>
            <div className="border-t border-linea p-4"><FormularioFiltros id="f-celu" listas={listas} v={valores} /></div>
          </details>
          <div className="hidden rounded-md bg-papel p-4 ring-1 ring-linea lg:sticky lg:top-24 lg:block">
            <FormularioFiltros id="f-compu" listas={listas} v={valores} />
          </div>
        </aside>
        <section aria-live="polite">
          {!tiendaConfigurada() ? (
            <p className="aviso">La tienda está en configuración. Volvé pronto.</p>
          ) : productos.length === 0 ? (
            <div className="rounded-md bg-papel p-6 ring-1 ring-linea">
              <p className="font-semibold">{sinNada ? "Todavía no hay zapatillas publicadas." : soloSeccion ? "Todavía no hay zapatillas publicadas en esta sección." : "No encontramos zapatillas con esa búsqueda."}</p>
              <p className="mt-1 text-gris">{sinNada ? "Estamos cargando el catálogo. Volvé en unos días." : soloSeccion ? "Probá con otra sección o volvé en unos días." : "Probá con menos filtros o con otra palabra."}</p>
              {!sinNada && <Link href="/catalogo" className="boton-claro mt-4">Ver todo el catálogo</Link>}
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-gris">{productos.length} {productos.length === 1 ? "zapatilla" : "zapatillas"}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {productos.map((p) => <TarjetaProducto key={p.id} p={p} />)}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
