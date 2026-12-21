import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { ContadorCarrito } from "./ContadorCarrito";

export function Encabezado() {
  return (
    <header className="sticky top-0 z-30 bg-tinta text-papel">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-3" aria-label="Inicio">
          <Logo className="h-8 w-auto text-papel" />
          <span className="hidden text-sm font-black uppercase tracking-[0.2em] sm:inline">Zapatillas Munro</span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-4" aria-label="Principal">
          <Link href="/catalogo" className="px-2 py-2 text-sm font-bold uppercase hover:underline">Catálogo</Link>
          <ContadorCarrito />
        </nav>
      </div>
      <form action="/catalogo" className="mx-auto max-w-6xl px-4 pb-3" role="search">
        <label htmlFor="buscar" className="sr-only">Buscar zapatillas</label>
        <input id="buscar" name="q" type="search" placeholder="Buscar modelo, marca o color" className="w-full border border-gris bg-tinta px-3 py-2 text-papel placeholder:text-zinc-400 focus:border-papel" />
      </form>
    </header>
  );
}
