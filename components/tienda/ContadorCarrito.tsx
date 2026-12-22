"use client";

import Link from "next/link";
import { useMontado } from "@/lib/montado";
import { useCarrito } from "@/lib/carrito";

export function ContadorCarrito() {
  const items = useCarrito((s) => s.items);
  const montado = useMontado();
  const total = montado ? items.reduce((a, i) => a + i.cantidad, 0) : 0;
  return (
    <Link href="/carrito" className="inline-flex items-center gap-2 rounded-md border border-white/30 py-1.5 pl-3 pr-1.5 text-sm font-semibold hover:border-papel" aria-label={`Carrito, ${total} ${total === 1 ? "producto" : "productos"}`}>
      Carrito
      <span className={`min-w-6 rounded px-1.5 py-0.5 text-center text-xs font-bold ${total > 0 ? "bg-cartel text-tinta" : "bg-white/15 text-papel"}`}>{total}</span>
    </Link>
  );
}
