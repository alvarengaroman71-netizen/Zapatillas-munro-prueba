import Link from "next/link";
import { buscarProductos, listasFiltros, tiendaConfigurada } from "@/lib/tienda";
import { TarjetaProducto } from "@/components/tienda/TarjetaProducto";
import { Logo } from "@/components/ui/Logo";

export const dynamic = "force-dynamic";

export default async function Inicio() {
  const [productos, { categorias }] = await Promise.all([buscarProductos({}, 8), listasFiltros()]);
  return (
    <div className="space-y-12">
      <section className="relative overflow-hidden bg-tinta px-6 py-14 text-papel sm:px-12 sm:py-20">
        <div className="absolute -right-10 -top-10 h-64 w-64 rotate-12 border-[24px] border-zinc-800" aria-hidden />
        <Logo className="relative h-16 w-auto text-papel sm:h-20" />
        <h1 className="relative mt-6 max-w-xl text-4xl font-black uppercase leading-none tracking-tight sm:text-6xl">Calle, estilo y origen verificado.</h1>
        <p className="relative mt-4 max-w-md text-zinc-300">Zapatillas urbanas y lifestyle. Pagás con Mercado Pago o pedís por WhatsApp.</p>
        <Link href="/catalogo" className="relative mt-8 inline-flex border-2 border-papel px-6 py-3 font-bold uppercase hover:bg-papel hover:text-tinta">Ver catálogo</Link>
      </section>

      {categorias.length > 0 && (
        <section aria-labelledby="titulo-categorias">
          <h2 id="titulo-categorias" className="subtitulo mb-4">Secciones</h2>
          <div className="flex flex-wrap gap-2">
            {categorias.map((c) => (
              <Link key={c.slug} href={`/catalogo?categoria=${c.slug}`} className="border-2 border-tinta px-4 py-2 text-sm font-bold uppercase hover:bg-tinta hover:text-papel">{c.nombre}</Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="titulo-destacados">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="titulo-destacados" className="subtitulo">Destacados</h2>
          <Link href="/catalogo" className="text-sm font-bold uppercase underline">Ver todo</Link>
        </div>
        {!tiendaConfigurada() ? (
          <p className="aviso">La tienda está en configuración. Volvé pronto.</p>
        ) : productos.length === 0 ? (
          <p className="aviso">Todavía no hay productos publicados.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {productos.map((p) => <TarjetaProducto key={p.id} p={p} />)}
          </div>
        )}
      </section>
    </div>
  );
}
