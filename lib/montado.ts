"use client";

import { useSyncExternalStore } from "react";

const suscribir = () => () => {};

/** true solo en el navegador (evita diferencias de hidratación con el carrito guardado en localStorage). */
export function useMontado(): boolean {
  return useSyncExternalStore(suscribir, () => true, () => false);
}
