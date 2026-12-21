"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCarrito, claveIntento, olvidarIntento } from "@/lib/carrito";
import { useInfoCarrito } from "./VistaCarrito";
import { formatearPrecio } from "@/lib/dinero";

type Opciones = { pagoWeb: boolean; whatsapp: boolean; minutosWeb: number; horasWhatsapp: number; textoEnvios: string };

export function FormularioCheckout({ opciones }: { opciones: Opciones }) {
  const router = useRouter();
  const { items, info } = useInfoCarrito();
  const vaciar = useCarrito((s) => s.vaciar);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<"web" | "whatsapp" | null>(null);

  if (info === null) return <p className="aviso">Cargando…</p>;
  if (items.length === 0) return <p className="aviso">Tu carrito está vacío. <Link href="/catalogo" className="underline">Ver catálogo</Link></p>;
  const total = items.reduce((a, i) => a + (info[i.varianteId]?.precio_centavos ?? 0) * i.cantidad, 0);

  async function enviar(canal: "web" | "whatsapp", form: HTMLFormElement) {
    setError(null);
    if (!form.reportValidity()) return;
    const d = new FormData(form);
    const cuerpo = {
      items: items.map((i) => ({ variante_id: i.varianteId, cantidad: i.cantidad })),
      cliente: {
        nombre: String(d.get("nombre") ?? ""), telefono: String(d.get("telefono") ?? ""), email: String(d.get("email") ?? ""),
        notas: String(d.get("notas") ?? ""), consentimiento: d.get("consentimiento") === "on",
      },
      clave: claveIntento(),
    };
    setEnviando(canal);
    try {
      const r = await fetch(canal === "web" ? "/api/checkout" : "/api/pedido-whatsapp", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
      });
      const datos = await r.json();
      if (!r.ok && !datos.codigo) { setError(datos.error ?? "No se pudo crear el pedido."); return; }
      olvidarIntento();
      vaciar();
      if (canal === "whatsapp" && datos.enlace) {
        window.open(datos.enlace, "_blank", "noopener");
        router.push(`/pedido/${datos.codigo}?whatsapp=1`);
      } else if (datos.urlPago) {
        window.location.href = datos.urlPago;
      } else {
        router.push(`/pedido/${datos.codigo}`);
      }
    } catch {
      setError("No hay conexión. Probá de nuevo.");
    } finally {
      setEnviando(null);
    }
  }

  return (
    <form className="grid gap-6 lg:grid-cols-[1fr_320px]" onSubmit={(e) => e.preventDefault()}>
      <div className="space-y-4">
        <div>
          <label className="etiqueta" htmlFor="nombre">Nombre y apellido</label>
          <input id="nombre" name="nombre" required minLength={2} maxLength={120} autoComplete="name" className="campo" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="telefono">Teléfono (con código de área)</label>
          <input id="telefono" name="telefono" required inputMode="tel" pattern="\+?[0-9 ()\-]{8,25}" autoComplete="tel" className="campo" placeholder="11 5555 5555" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="email">Email {opciones.pagoWeb ? "(obligatorio para pagar en línea)" : "(opcional)"}</label>
          <input id="email" name="email" type="email" maxLength={200} autoComplete="email" className="campo" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="notas">Notas para el pedido (opcional)</label>
          <textarea id="notas" name="notas" maxLength={1000} rows={3} className="campo" />
        </div>
        <p className="aviso">{opciones.textoEnvios}</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consentimiento" required className="mt-1 h-4 w-4" />
          <span>Acepto que Zapatillas Munro use mis datos solo para gestionar este pedido, según la <Link href="/legal/privacidad" className="underline" target="_blank">política de privacidad</Link> (Ley 25.326). Puedo pedir acceso o supresión de mis datos.</span>
        </label>
        {error && <p className="aviso-error" role="alert">{error}</p>}
      </div>
      <aside className="tarjeta h-fit space-y-3">
        <p className="flex justify-between text-lg font-black"><span>Total</span><span>{formatearPrecio(total)}</span></p>
        {opciones.pagoWeb && (
          <button type="button" className="boton w-full" disabled={enviando !== null}
            onClick={(e) => { const f = e.currentTarget.form; if (f) { const email = f.elements.namedItem("email") as HTMLInputElement; email.required = true; enviar("web", f); } }}>
            {enviando === "web" ? "Reservando…" : "Pagar con Mercado Pago"}
          </button>
        )}
        {opciones.pagoWeb && <p className="text-xs text-gris">Reservamos tu talle {opciones.minutosWeb} minutos mientras pagás.</p>}
        {opciones.whatsapp && (
          <button type="button" className="boton-claro w-full" disabled={enviando !== null}
            onClick={(e) => { const f = e.currentTarget.form; if (f) { (f.elements.namedItem("email") as HTMLInputElement).required = false; enviar("whatsapp", f); } }}>
            {enviando === "whatsapp" ? "Reservando…" : "Pedir por WhatsApp"}
          </button>
        )}
        {opciones.whatsapp && <p className="text-xs text-gris">Reservamos tu pedido {opciones.horasWhatsapp} horas y te confirmamos por WhatsApp. Tenés que enviar el mensaje que se abre.</p>}
        {!opciones.pagoWeb && !opciones.whatsapp && <p className="aviso">Las compras todavía no están habilitadas.</p>}
      </aside>
    </form>
  );
}
