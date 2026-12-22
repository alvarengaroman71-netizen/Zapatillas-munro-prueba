import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { ContadorCarrito } from "./ContadorCarrito";

export function Encabezado() {
  return (
    <header className="sobre-oscuro sticky top-0 z-30 bg-tinta text-papel">
      <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:gap-x-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Zapatillas Munro, inicio">
          <Logo className="h-7 w-auto text-cartel" />
          <span className="hidden font-cartel text-2xl font-extrabold leading-none sm:inline">Zapatillas Munro</span>
        </Link>
        <form action="/catalogo" role="search" className="col-span-3 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 md:mx-auto md:w-full md:max-w-lg">
          <label htmlFor="buscar" className="sr-only">Buscar zapatillas</label>
          <input
            id="buscar"
            name="q"
            type="search"
            enterKeyHint="search"
            placeholder="Buscá modelo, marca o color"
            className="w-full rounded-md border border-white/25 bg-white/10 px-3 py-2 text-base text-papel placeholder:text-white/60 focus:border-cartel focus:bg-white/15 focus:outline-none"
          />
        </form>
        <nav className="col-start-3 flex items-center gap-1 sm:gap-3" aria-label="Principal">
          <Link href="/catalogo" className="rounded px-2 py-2 text-sm font-semibold hover:bg-white/10">Catálogo</Link>
          <ContadorCarrito />
        </nav>
      </div>
    </header>
  );
}
