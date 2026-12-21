"use client";

import { useEffect } from "react";

/** Pide confirmación antes de enviar formularios cuyo botón tenga data-confirmar. */
export function ConfirmarEnvios() {
  useEffect(() => {
    const manejar = (e: SubmitEvent) => {
      const boton = e.submitter as HTMLElement | null;
      const texto = boton?.dataset.confirmar;
      if (texto && !window.confirm(texto)) e.preventDefault();
    };
    document.addEventListener("submit", manejar, true);
    return () => document.removeEventListener("submit", manejar, true);
  }, []);
  return null;
}
