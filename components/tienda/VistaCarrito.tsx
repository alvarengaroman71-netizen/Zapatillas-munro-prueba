"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useMontado } from "@/lib/montado";
import { useCarrito, MAX_POR_TALLE } from "@/lib/carrito";
import { formatearPrecio } from "@/lib/dinero";

export type InfoVariante = { variante_id: string; nombre: string; talle: string; slug: string; precio_centavos: number; disponible: number; imagen: string | null };

/** Trae del servidor el precio y el stock actuales de lo que hay en el carrito. */
export function useInfoCarrito() {
  const items = useCarrito((s) => s.items);
  const [info, setInfo] = useState<Record<string, InfoVariante> | null>(null);
  const ids = items.map((i) => i.varianteId).join(",");
  useEffect(() => {
    if (!ids) return;
    let cancelado = false;
    fetch("/api/carrito/validar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ variantes: ids.split(",") }) })
      .then((r) => r.json())
      .then((d: { items: InfoVariante[] }) => { if (!cancelado) setInfo(Object.fromEntries(d.items.map((x) => [x.variante_id, x]))); })
      .catch(() => { if (!cancelado) setInfo({}); });
    return () => { cancelado = true; };
  }, [ids]);
  return { items, info: ids ? info : ({} as Record<string, InfoVariante>) };
}

export function VistaCarrito() {
  const { items, info } = useInfoCarrito();
  const { cambiarCantidad, quitar } = useCarrito();
  const montado = useMontado();
  if (!montado || info === null) return <p className="aviso">Cargando carrito…</p>;
  if (items.length === 0) return (
    <div className="space-y-4">
      <p className="aviso">Tu carrito está vacío.</p>
      <Link href="/catalogo" className="boton">Ver catálogo</Link>
    </div>
  );

  const filas = items.map((i) => {
    const v = info[i.varianteId];
    const problema = !v ? "Ya no está disponible" : v.disponible < i.cantidad ? (v.disponible > 0 ? `Solo quedan ${v.disponible}` : "Sin stock") : null;
    return { i, v, problema };
  });
  const total = filas.reduce((a, f) => a + (f.v ? f.v.precio_centavos * f.i.cantidad : 0), 0);
  const hayProblemas = filas.some((f) => f.problema);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <ul className="divide-y divide-linea border border-linea">
        {filas.map(({ i, v, problema }) => (
          <li key={i.varianteId} className="flex gap-3 p-3">
            <div className="relative h-20 w-20 shrink-0 bg-humo">
              {v?.imagen && <Image src={v.imagen} alt={i.nombre} fill sizes="80px" className="object-cover" />}
            </div>
            <div className="flex-1 space-y-1">
              <Link href={`/producto/${i.slug}`} className="font-bold hover:underline">{v?.nombre ?? i.nombre}</Link>
              <p className="text-sm text-gris">Talle {i.talle}</p>
              {v && <p className="text-sm font-semibold">{formatearPrecio(v.precio_centavos)} c/u</p>}
              {problema && <p className="text-sm font-semibold text-alerta">{problema}</p>}
              <div className="flex items-center gap-2 pt-1">
                <label className="sr-only" htmlFor={`cant-${i.varianteId}`}>Cantidad</label>
                <select id={`cant-${i.varianteId}`} value={i.cantidad} onChange={(e) => cambiarCantidad(i.varianteId, Number(e.target.value))} className="border border-linea px-2 py-1">
                  {Array.from({ length: MAX_POR_TALLE }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <button type="button" onClick={() => quitar(i.varianteId)} className="text-sm underline">Quitar</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <aside className="tarjeta h-fit space-y-4">
        <p className="flex justify-between text-lg font-black"><span>Total</span><span>{formatearPrecio(total)}</span></p>
        <p className="text-xs text-gris">El envío se coordina por WhatsApp. El precio final lo confirma el servidor al reservar.</p>
        {hayProblemas ? (
          <p className="aviso-error">Ajustá los productos marcados para continuar.</p>
        ) : (
          <Link href="/checkout" className="boton w-full">Continuar</Link>
        )}
      </aside>
    </div>
  );
}
