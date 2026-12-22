"use client";

import { useState } from "react";
import Link from "next/link";
import { useCarrito } from "@/lib/carrito";

type Variante = { id: string; talle: string; disponible: number };

export function SelectorTalle({ variantes, nombre, slug }: { variantes: Variante[]; nombre: string; slug: string }) {
  const [elegida, setElegida] = useState<string | null>(null);
  const [agregado, setAgregado] = useState(false);
  const agregar = useCarrito((s) => s.agregar);
  const variante = variantes.find((v) => v.id === elegida);

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="etiqueta">Elegí tu talle (AR)</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {variantes.map((v) => {
            const sinStock = v.disponible <= 0;
            return (
              <button
                key={v.id}
                type="button"
                disabled={sinStock}
                aria-pressed={elegida === v.id}
                onClick={() => { setElegida(v.id); setAgregado(false); }}
                className={`rounded-md border-2 py-3 text-base font-bold ${elegida === v.id ? "border-tinta bg-tinta text-papel" : "border-linea bg-papel hover:border-tinta"} disabled:cursor-not-allowed disabled:text-zinc-400 disabled:line-through`}
              >
                {v.talle}
              </button>
            );
          })}
        </div>
      </fieldset>
      {variante && variante.disponible <= 3 && <p className="text-sm text-gris">Quedan {variante.disponible} en este talle.</p>}
      <button
        type="button"
        className="boton w-full"
        disabled={!variante}
        onClick={() => {
          if (!variante) return;
          agregar({ varianteId: variante.id, cantidad: 1, nombre, talle: variante.talle, slug });
          setAgregado(true);
        }}
      >
        {variante ? "Agregar al carrito" : "Elegí un talle"}
      </button>
      {agregado && (
        <p className="aviso-ok" role="status">
          Agregado. <Link href="/carrito" className="font-bold underline">Ir al carrito</Link>
        </p>
      )}
    </div>
  );
}
