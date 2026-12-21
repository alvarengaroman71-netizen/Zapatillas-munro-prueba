import { Encabezado } from "@/components/tienda/Encabezado";
import { PieDePagina } from "@/components/tienda/PieDePagina";

export default function LayoutTienda({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-papel focus:p-2">Saltar al contenido</a>
      <Encabezado />
      <main id="contenido" className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <PieDePagina />
    </>
  );
}
