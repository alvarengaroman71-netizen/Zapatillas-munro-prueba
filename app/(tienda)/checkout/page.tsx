import type { Metadata } from "next";
import { FormularioCheckout } from "@/components/tienda/FormularioCheckout";
import { configuracionPublica } from "@/lib/tienda";
import { integraciones } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Finalizar compra", robots: { index: false } };

export default async function Checkout() {
  const conf = await configuracionPublica();
  const opciones = {
    pagoWeb: Boolean(conf?.compra_web_habilitada && integraciones.mercadoPago()),
    whatsapp: Boolean(conf?.whatsapp_numero),
    minutosWeb: conf?.reserva_web_minutos ?? 30,
    horasWhatsapp: conf?.reserva_whatsapp_horas ?? 24,
    textoEnvios: conf?.texto_envios ?? "El envío se coordina por WhatsApp después de la compra.",
  };
  return (
    <div className="space-y-6">
      <h1 className="titulo">Tus datos</h1>
      <FormularioCheckout opciones={opciones} />
    </div>
  );
}
