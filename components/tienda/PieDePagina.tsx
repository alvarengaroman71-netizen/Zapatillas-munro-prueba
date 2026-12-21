import Link from "next/link";

export function PieDePagina() {
  return (
    <footer className="mt-16 border-t-4 border-tinta bg-humo">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-3">
        <div>
          <p className="font-black uppercase tracking-widest">Zapatillas Munro</p>
          <p className="mt-2 text-gris">Zapatillas urbanas y lifestyle. Solo publicamos productos con origen verificado.</p>
        </div>
        <nav aria-label="Información legal" className="flex flex-col gap-2">
          <Link href="/legal/privacidad" className="hover:underline">Política de privacidad</Link>
          <Link href="/legal/terminos" className="hover:underline">Términos y condiciones</Link>
          <Link href="/legal/garantia" className="hover:underline">Garantía y devoluciones</Link>
        </nav>
        <p className="text-gris">© {new Date().getFullYear()} Zapatillas Munro</p>
      </div>
    </footer>
  );
}
