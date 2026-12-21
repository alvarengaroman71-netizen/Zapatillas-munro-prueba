import { formatearPrecio } from "./dinero";

export type ItemMensaje = { nombre: string; talle: string; cantidad: number; precioUnitarioCentavos: number };

/** Mensaje prearmado del pedido por WhatsApp (Parte 1, 9.2, paso 3). */
export function armarMensajeWhatsapp(p: {
  codigo: string;
  items: ItemMensaje[];
  totalCentavos: number;
  nombre: string;
  telefono: string;
  notas?: string | null;
  urlSeguimiento: string;
}): string {
  const lineas = [
    `Hola! Quiero hacer este pedido en Zapatillas Munro.`,
    ``,
    `Pedido: ${p.codigo}`,
    ...p.items.map((i) => `• ${i.cantidad} x ${i.nombre} · talle ${i.talle} · ${formatearPrecio(i.precioUnitarioCentavos * i.cantidad)}`),
    ``,
    `Total: ${formatearPrecio(p.totalCentavos)}`,
    ``,
    `Nombre: ${p.nombre}`,
    `Teléfono: ${p.telefono}`,
  ];
  if (p.notas) lineas.push(`Notas: ${p.notas}`);
  lineas.push(``, `Seguimiento: ${p.urlSeguimiento}`);
  return lineas.join("\n");
}

/** Enlace wa.me. El número va solo con dígitos y código de país (por ejemplo 5491112345678). */
export function enlaceWhatsapp(numero: string, mensaje: string): string {
  const digitos = numero.replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 15) throw new Error("numero_whatsapp_invalido");
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`;
}
