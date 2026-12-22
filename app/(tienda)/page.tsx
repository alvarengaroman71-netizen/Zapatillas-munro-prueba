import Link from "next/link";
import { buscarProductos, listasFiltros, tiendaConfigurada } from "@/lib/tienda";
import { TarjetaProducto } from "@/components/tienda/TarjetaProducto";

export const dynamic = "force-dynamic";

/** Marcas que ocupan el doble de lugar en la portada (las que más buscan). */
const MARCAS_GRANDES = ["nike", "adidas", "jordan", "new-balance"];
/** Secciones que se pintan con el amarillo del cartel. */
const SECCIONES_CARTEL = ["liquidacion-importadas"];

export default async function Inicio() {
  const [productos, { categorias, marcas }] = await Promise.all([buscarProductos({}, 8), listasFiltros()]);
  const slugsMarca = new Set(marcas.map((m) => m.slug));
  const deMarca = categorias.filter((c) => slugsMarca.has(c.slug));
  const grandes = MARCAS_GRANDES.map((s) => deMarca.find((c) => c.slug === s)).filter((c): c is (typeof deMarca)[number] => !!c);
  const chicas = deMarca.filter((c) => !MARCAS_GRANDES.includes(c.slug));
  const otras = categorias.filter((c) => !slugsMarca.has(c.slug));
  const nombresMarca = grandes.slice(0, 3).map((c) => c.nombre);

  return (
    <div className="space-y-12 sm:space-y-16">
      <section className="-mx-4 -mt-6 bg-cartel px-4 pb-8 pt-7 sm:mx-0 sm:mt-0 sm:rounded-md sm:px-10 sm:pb-12 sm:pt-10" aria-labelledby="cartel">
        <h1 id="cartel" className="font-cartel text-[19vw] font-black uppercase leading-[0.82] tracking-tight sm:text-[7.5rem] lg:text-[9.5rem]">
          Zapatillas<br />Munro
        </h1>
        <p className="mt-5 max-w-md text-lg leading-snug">
          {nombresMarca.length > 0 ? `${nombresMarca.join(", ")} y muchas más. ` : ""}Elegí la sección, mirá los talles y pedí por WhatsApp o pagá con Mercado Pago.
        </p>
        <form action="/catalogo" role="search" className="mt-6 flex max-w-xl gap-2">
          <label htmlFor="buscar-portada" className="sr-only">Buscar zapatillas</label>
          <input id="buscar-portada" name="q" type="search" enterKeyHint="search" placeholder="Ej.: Campus negra, Air Force 38" className="campo min-w-0 flex-1 border-tinta py-3" />
          <button className="boton shrink-0">Buscar</button>
        </form>
      </section>

      {deMarca.length > 0 && (
        <section aria-labelledby="titulo-marcas">
          <h2 id="titulo-marcas" className="subtitulo mb-4">Elegí tu marca</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
            {grandes.map((c) => (
              <li key={c.slug} className="col-span-2 sm:col-span-2 lg:col-span-3">
                <Link href={`/catalogo?categoria=${c.slug}`} className="flex h-28 items-end rounded-md bg-tinta p-4 text-papel transition-colors hover:bg-black sm:h-40 sm:p-6">
                  <span className="font-cartel text-5xl font-black leading-none sm:text-7xl">{c.nombre}</span>
                </Link>
              </li>
            ))}
            {chicas.map((c) => (
              <li key={c.slug}>
                <Link href={`/catalogo?categoria=${c.slug}`} className="flex h-20 items-end rounded-md bg-papel p-3 ring-1 ring-linea transition-shadow hover:ring-2 hover:ring-tinta sm:h-24">
                  <span className="font-cartel text-3xl font-extrabold leading-none">{c.nombre}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {otras.length > 0 && (
        <section aria-labelledby="titulo-secciones">
          <h2 id="titulo-secciones" className="subtitulo mb-4">Más para buscar</h2>
          <ul className="flex flex-wrap gap-2">
            {otras.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/catalogo?categoria=${c.slug}`}
                  className={`inline-flex rounded-md px-4 py-2.5 text-base font-semibold ring-1 transition-shadow hover:ring-2 ${SECCIONES_CARTEL.includes(c.slug) ? "bg-cartel ring-tinta hover:ring-tinta" : "bg-papel ring-linea hover:ring-tinta"}`}
                >
                  {c.nombre}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!tiendaConfigurada() ? (
        <p className="aviso">La tienda está en configuración. Volvé pronto.</p>
      ) : productos.length > 0 && (
        <section aria-labelledby="titulo-destacados">
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 id="titulo-destacados" className="subtitulo">Destacadas</h2>
            <Link href="/catalogo" className="text-sm font-semibold underline underline-offset-4">Ver todas</Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {productos.map((p) => <TarjetaProducto key={p.id} p={p} />)}
          </div>
        </section>
      )}
    </div>
  );
}
