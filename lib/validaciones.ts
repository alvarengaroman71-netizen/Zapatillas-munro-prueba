import { z } from "zod";

/** Esquemas compartidos entre formularios y servidor (Zod). */

export const itemCarrito = z.object({
  variante_id: z.uuid(),
  cantidad: z.number().int().min(1).max(10),
});

export const datosCliente = z.object({
  nombre: z.string().trim().min(2, "Escribí tu nombre").max(120),
  telefono: z.string().trim().regex(/^\+?[0-9 ()-]{8,25}$/, "Teléfono no válido (solo números, con código de área)"),
  email: z.string().trim().toLowerCase().email("Email no válido").max(200).optional().or(z.literal("")),
  notas: z.string().trim().max(1000).optional().or(z.literal("")),
  consentimiento: z.literal(true, { error: "Tenés que aceptar la política de privacidad" }),
});

export const pedidoNuevo = z.object({
  items: z.array(itemCarrito).min(1, "El carrito está vacío").max(20),
  cliente: datosCliente,
  clave: z.string().regex(/^[A-Za-z0-9_-]{16,80}$/),
});

export const pedidoWeb = pedidoNuevo.extend({
  cliente: datosCliente.extend({ email: z.string().trim().toLowerCase().email("Email no válido").max(200) }),
});

export const slugValido = z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones");

export const productoFormulario = z.object({
  nombre: z.string().trim().min(2, "Escribí el nombre").max(120),
  slug: slugValido.max(120),
  category_id: z.uuid("Elegí una categoría"),
  brand_id: z.uuid().nullable(),
  modelo: z.string().trim().max(120).nullable(),
  colorway: z.string().trim().max(120).nullable(),
  descripcion: z.string().trim().max(5000),
  destacado: z.boolean(),
});

export const codigoPedido = z.string().regex(/^ZM-[A-Z2-9]{10}$/);

export const TIPOS_DOCUMENTO = ["factura", "certificado_importador", "autorizacion_marca", "declaracion_origen", "comprobante_compra", "otro"] as const;
export const MIME_FOTOS = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export const MIME_DOCUMENTOS = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const MAX_FOTO_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENTO_BYTES = 10 * 1024 * 1024;
