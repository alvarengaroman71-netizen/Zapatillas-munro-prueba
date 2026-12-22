import type { Metadata } from "next";
import { buscarProductos, listasFiltros, tiendaConfigurada } from "@/lib/tienda";
import { TarjetaProducto } from "@/components/tienda/TarjetaProducto";
import { pesosACentavos } from "@/lib/dinero";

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

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside>
        <form className="space-y-4 border border-linea p-4" aria-label="Filtros">
          <h1 className="titulo">Catálogo</h1>
          <div>
            <label className="etiqueta" htmlFor="q">Buscar</label>
            <input id="q" name="q" defaultValue={filtros.q} className="campo" placeholder="Modelo, marca o color" />
          </div>
          <div>
            <label className="etiqueta" htmlFor="categoria">Sección</label>
            <select id="categoria" name="categoria" defaultValue={filtros.categoria ?? ""} className="campo">
              <option value="">Todos</option>
              {listas.categorias.map((c) => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
            </select>
          </div>
          {listas.marcas.length > 0 && (
            <div>
              <label className="etiqueta" htmlFor="marca">Marca</label>
              <select id="marca" name="marca" defaultValue={filtros.marca ?? ""} className="campo">
                <option value="">Todas</option>
                {listas.marcas.map((m) => <option key={m.slug} value={m.slug}>{m.nombre}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="etiqueta" htmlFor="talle">Talle con stock</label>
            <select id="talle" name="talle" defaultValue={filtros.talle ?? ""} className="campo">
              <option value="">Cualquiera</option>
              {listas.talles.map((t) => <option key={`${t.sistema}-${t.codigo}`} value={t.codigo}>{t.codigo} {t.sistema}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="etiqueta" htmlFor="min">Desde $</label>
              <input id="min" name="min" inputMode="numeric" defaultValue={uno(sp.min)} className="campo" />
            </div>
            <div>
              <label className="etiqueta" htmlFor="max">Hasta $</label>
              <input id="max" name="max" inputMode="numeric" defaultValue={uno(sp.max)} className="campo" />
            </div>
          </div>
          <div>
            <label className="etiqueta" htmlFor="orden">Ordenar</label>
            <select id="orden" name="orden" defaultValue={filtros.orden ?? ""} className="campo">
              <option value="">Destacados</option>
              <option value="nuevos">Más nuevos</option>
              <option value="precio_asc">Menor precio</option>
              <option value="precio_desc">Mayor precio</option>
            </select>
          </div>
          <button className="boton w-full">Filtrar</button>
        </form>
      </aside>
      <section aria-live="polite">
        {!tiendaConfigurada() ? (
          <p className="aviso">La tienda está en configuración. Volvé pronto.</p>
        ) : productos.length === 0 ? (
          <p className="aviso">No encontramos zapatillas con esos filtros.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-gris">{productos.length} {productos.length === 1 ? "producto" : "productos"}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {productos.map((p) => <TarjetaProducto key={p.id} p={p} />)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
