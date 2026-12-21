import type { Metadata } from "next";
import { VistaCarrito } from "@/components/tienda/VistaCarrito";

export const metadata: Metadata = { title: "Carrito" };

export default function Carrito() {
  return (
    <div className="space-y-6">
      <h1 className="titulo">Carrito</h1>
      <VistaCarrito />
    </div>
  );
}
