"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AccionesPedido({ codigo, puedePagar, puedeCancelar }: { codigo: string; puedePagar: boolean; puedeCancelar: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function pagar() {
    setOcupado(true); setError(null);
    const r = await fetch(`/api/pedido/${codigo}/pagar`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (d.urlPago) window.location.href = d.urlPago;
    else setError(d.error ?? "No se pudo abrir el pago.");
  }
  async function cancelar() {
    if (!confirm("¿Seguro que querés cancelar el pedido? Se libera la reserva.")) return;
    setOcupado(true); setError(null);
    const r = await fetch(`/api/pedido/${codigo}/cancelar`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) setError(d.error ?? "No se pudo cancelar.");
    router.refresh();
  }
  if (!puedePagar && !puedeCancelar) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {puedePagar && <button className="boton" disabled={ocupado} onClick={pagar}>Pagar con Mercado Pago</button>}
        {puedeCancelar && <button className="boton-claro" disabled={ocupado} onClick={cancelar}>Cancelar pedido</button>}
      </div>
      {error && <p className="aviso-error" role="alert">{error}</p>}
    </div>
  );
}
