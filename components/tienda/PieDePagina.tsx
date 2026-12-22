import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

export function PieDePagina() {
  return (
    <footer className="sobre-oscuro mt-16 bg-tinta text-papel">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo className="h-8 w-auto text-cartel" />
          <p className="mt-3 max-w-xs text-white/75">Zapatillas urbanas y lifestyle. Solo publicamos productos con origen verificado.</p>
        </div>
        <nav aria-label="Información legal" className="flex flex-col gap-2">
          <Link href="/legal/privacidad" className="hover:underline">Política de privacidad</Link>
          <Link href="/legal/terminos" className="hover:underline">Términos y condiciones</Link>
          <Link href="/legal/garantia" className="hover:underline">Garantía y devoluciones</Link>
        </nav>
        <div className="flex flex-col gap-2">
          <Link href="/catalogo" className="hover:underline">Ver todo el catálogo</Link>
          <p className="text-white/60">© {new Date().getFullYear()} Zapatillas Munro</p>
        </div>
      </div>
    </footer>
  );
}
