"use client";

import Link from "next/link";
import { useMontado } from "@/lib/montado";
import { useCarrito } from "@/lib/carrito";

export function ContadorCarrito() {
  const items = useCarrito((s) => s.items);
  const montado = useMontado();
  const total = montado ? items.reduce((a, i) => a + i.cantidad, 0) : 0;
  return (
    <Link href="/carrito" className="relative inline-flex items-center gap-2 border-2 border-papel px-3 py-2 text-sm font-bold uppercase hover:bg-papel hover:text-tinta" aria-label={`Carrito, ${total} productos`}>
      Carrito
      <span className="min-w-6 bg-papel px-1.5 text-center text-tinta">{total}</span>
    </Link>
  );
}
