/** Textos para personas de los estados del pedido (Parte 1, 4.1). */
export const ESTADOS_PEDIDO: Record<string, { texto: string; explicacion: string }> = {
  pendiente_pago: { texto: "Esperando el pago", explicacion: "Tu talle está reservado mientras completás el pago." },
  pendiente_confirmacion: { texto: "Esperando confirmación", explicacion: "Tu pedido está reservado. Te escribimos por WhatsApp para confirmarlo." },
  pagado: { texto: "Pagado", explicacion: "Recibimos tu pago. Te escribimos para coordinar la entrega." },
  a_coordinar: { texto: "Confirmado", explicacion: "Tu pedido está confirmado. El pago y la entrega se coordinan por WhatsApp." },
  requiere_revision: { texto: "En revisión", explicacion: "Tu pago llegó después de que venciera la reserva. Lo estamos revisando y te vamos a contactar." },
  preparando: { texto: "Preparando", explicacion: "Estamos preparando tu pedido." },
  enviado: { texto: "Enviado", explicacion: "Tu pedido está en camino." },
  entregado: { texto: "Entregado", explicacion: "¡Que lo disfrutes!" },
  cancelado: { texto: "Cancelado", explicacion: "Este pedido fue cancelado." },
  expirado: { texto: "Vencido", explicacion: "La reserva venció sin pago ni confirmación." },
};

export const ESTADOS_PAGO: Record<string, string> = {
  pendiente: "Pendiente", en_proceso: "En proceso", aprobado: "Aprobado", rechazado: "Rechazado",
  cancelado: "Cancelado", reembolsado: "Reembolsado", contracargo: "Contracargo",
};

export const SITUACIONES_ORIGEN: Record<string, { texto: string; explicacion: string }> = {
  pendiente: { texto: "Pendiente", explicacion: "Sin verificación documental. No se puede publicar." },
  marca_verificada: { texto: "Marca verificada", explicacion: "Producto de marca con documentación revisada. Se publica con su marca." },
  generico_legitimo: { texto: "Genérico legítimo", explicacion: "Sin marca ni diseño de terceros, con origen acreditado. Se publica como genérico." },
  rechazado: { texto: "Rechazado", explicacion: "No cumple las condiciones (por ejemplo, réplicas). No se publica." },
};

export const TIPOS_DOCUMENTO_TEXTO: Record<string, string> = {
  factura: "Factura del proveedor",
  certificado_importador: "Certificado del importador",
  autorizacion_marca: "Autorización de la marca",
  declaracion_origen: "Declaración de origen",
  comprobante_compra: "Comprobante de compra",
  otro: "Otro",
};
