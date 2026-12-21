"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Carrito en el navegador (Zustand + localStorage). Sin datos sensibles:
 * solo guarda qué talle y cuántos. El precio y el stock los recalcula el servidor.
 */
export type ItemCarrito = { varianteId: string; cantidad: number; nombre: string; talle: string; slug: string };

type Estado = {
  items: ItemCarrito[];
  agregar: (i: ItemCarrito) => void;
  cambiarCantidad: (varianteId: string, cantidad: number) => void;
  quitar: (varianteId: string) => void;
  vaciar: () => void;
};

export const MAX_POR_TALLE = 10;

export const useCarrito = create<Estado>()(
  persist(
    (set) => ({
      items: [],
      agregar: (i) =>
        set((s) => {
          const existente = s.items.find((x) => x.varianteId === i.varianteId);
          if (existente) {
            return { items: s.items.map((x) => (x.varianteId === i.varianteId ? { ...x, cantidad: Math.min(MAX_POR_TALLE, x.cantidad + i.cantidad) } : x)) };
          }
          return { items: [...s.items, { ...i, cantidad: Math.min(MAX_POR_TALLE, i.cantidad) }].slice(0, 20) };
        }),
      cambiarCantidad: (varianteId, cantidad) =>
        set((s) => ({
          items: s.items.map((x) => (x.varianteId === varianteId ? { ...x, cantidad: Math.max(1, Math.min(MAX_POR_TALLE, cantidad)) } : x)),
        })),
      quitar: (varianteId) => set((s) => ({ items: s.items.filter((x) => x.varianteId !== varianteId) })),
      vaciar: () => set({ items: [] }),
    }),
    { name: "zm-carrito", version: 1 },
  ),
);

/** Clave de idempotencia por intento de checkout: se conserva si el cliente reintenta el mismo envío. */
export function claveIntento(): string {
  const guardada = sessionStorage.getItem("zm-clave-intento");
  if (guardada) return guardada;
  const nueva = crypto.randomUUID().replace(/-/g, "");
  sessionStorage.setItem("zm-clave-intento", nueva);
  return nueva;
}
export function olvidarIntento() {
  sessionStorage.removeItem("zm-clave-intento");
}
