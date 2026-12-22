import { Encabezado } from "@/components/tienda/Encabezado";
import { PieDePagina } from "@/components/tienda/PieDePagina";

export default function LayoutTienda({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-papel focus:p-2">Saltar al contenido</a>
      <Encabezado />
      <main id="contenido" className="mx-auto min-h-[calc(100dvh-14rem)] max-w-6xl px-4 py-6 sm:py-8">{children}</main>
      <PieDePagina />
    </>
  );
}
