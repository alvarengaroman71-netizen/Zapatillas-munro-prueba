"use client";

import { useEffect, useState } from "react";

/** Casilla "marcar todas" para las filas de la lista de productos. */
export function MarcarTodas({ formId }: { formId: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Marcar todas las de esta página"
      className="h-5 w-5 accent-tinta"
      onChange={(e) => {
        const form = document.getElementById(formId) as HTMLFormElement | null;
        form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((c) => { c.checked = e.target.checked; });
        form?.dispatchEvent(new Event("change", { bubbles: true }));
      }}
    />
  );
}

/** Muestra cuántas filas están marcadas. */
export function ContadorMarcadas({ formId }: { formId: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const contar = () => setN(form.querySelectorAll('input[name="ids"]:checked').length);
    form.addEventListener("change", contar);
    contar();
    return () => form.removeEventListener("change", contar);
  }, [formId]);
  return <span aria-live="polite">{n === 0 ? "Marcá las zapatillas que querés cambiar" : n === 1 ? "1 marcada" : `${n} marcadas`}</span>;
}
