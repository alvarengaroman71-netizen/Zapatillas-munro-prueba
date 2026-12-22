/** Traduce los códigos de error de la base ('zm:clave') a mensajes para personas. */
const mensajes: Record<string, string> = {
  sin_sesion: "Tu sesión venció. Volvé a ingresar.",
  no_autorizado: "No tenés permiso para hacer esto.",
  situacion_inicial_invalida: "Todo producto nuevo empieza pendiente de verificación.",
  situacion_solo_por_funcion: "La situación de origen solo se cambia desde la sección de origen del producto.",
  rechazado_requiere_nueva_revision: "Un producto rechazado primero tiene que volver a 'pendiente' para una nueva revisión.",
  faltan_documentos_marca: "Para 'marca verificada' hace falta aprobar una factura, un certificado del importador o una autorización de la marca.",
  faltan_documentos_generico: "Para 'genérico legítimo' hace falta aprobar una declaración de origen o un comprobante de compra.",
  producto_con_pedidos_archivar: "Este producto tiene pedidos: no se puede borrar. Archivalo.",
  producto_con_movimientos_archivar: "Este producto tiene historial de stock: no se puede borrar. Archivalo.",
  documento_nace_pendiente: "Los documentos se cargan sin revisar.",
  reemplazo_invalido: "El documento a reemplazar no es de este producto.",
  documento_revisado_inmutable: "Un documento ya revisado no se puede cambiar ni borrar.",
  documento_solo_por_funcion: "Los documentos se revisan con los botones Aprobar o Rechazar.",
  documento_inmutable: "Los datos de un documento no se pueden editar.",
  documento_inexistente: "No encontramos ese documento.",
  origen_no_verificado: "Para publicarla hace falta verificar el origen, o apagar esa regla en Configuración.",
  documento_rechazado: "Ese papel fue rechazado: no se puede usar para otras zapatillas.",
  cantidad_invalida: "Marcá entre 1 y 500 zapatillas.",
  registro_inmutable: "Los registros de historial no se pueden modificar.",
  nota_obligatoria: "Escribí una nota explicando el motivo.",
  producto_inexistente: "No encontramos ese producto.",
  situacion_sin_cambios: "El producto ya está en esa situación.",
  resultado_invalido: "Elegí aprobar o rechazar.",
  delta_invalido: "Indicá cuántas unidades sumar o restar.",
  motivo_obligatorio: "Escribí el motivo.",
  variante_inexistente: "No encontramos ese talle.",
  ajuste_deja_negativo: "No podés restar más unidades de las disponibles.",
  precio_invalido: "El precio no es válido.",
  costo_invalido: "El costo no es válido.",
  no_podes_quitarte_owner: "No podés quitarte el rol de dueño a vos mismo.",
  nombre_obligatorio: "Escribí el nombre.",
  usuario_inexistente: "Ese usuario no existe.",
  ya_existe_owner: "Ya hay un dueño registrado.",
  pedido_inexistente: "No encontramos ese pedido.",
  transicion_no_permitida: "Ese cambio de estado no está permitido.",
  nota_demasiado_larga: "La nota es demasiado larga.",
  clave_idempotencia_invalida: "Volvé a intentar desde el carrito.",
  compra_web_deshabilitada: "El pago en línea todavía no está habilitado. Podés pedir por WhatsApp.",
  nombre_invalido: "Revisá tu nombre.",
  telefono_invalido: "Revisá tu teléfono (solo números, con código de área).",
  email_invalido: "Revisá tu email.",
  notas_demasiado_largas: "Las notas son demasiado largas.",
  items_invalidos: "Revisá los productos del carrito.",
  producto_no_disponible: "Uno de los productos ya no está disponible. Revisá tu carrito.",
  sin_stock: "No queda stock suficiente de algún talle. Revisá tu carrito.",
  pedido_no_confirmable: "Este pedido ya no se puede confirmar.",
  reserva_no_activa: "La reserva de este pedido ya venció.",
  pedido_no_cancelable: "Este pedido ya no se puede cancelar.",
  referencia_reembolso_obligatoria: "Escribí el número de operación del reembolso en Mercado Pago.",
  referencia_reembolso_invalida: "El número de operación no es válido.",
  caso_ya_resuelto: "Este caso ya estaba resuelto.",
  pago_inexistente: "No encontramos ese pago.",
};

export function mensajeError(e: unknown): string {
  const texto = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  const m = /zm:([a-z_]+)/.exec(texto);
  if (m && mensajes[m[1]]) return mensajes[m[1]];
  if (/duplicate key value.*slug/.test(texto)) return "Ya existe otro con ese nombre web (slug). Cambiá el nombre o el slug.";
  if (/producto_publicable/.test(texto)) return "Solo se pueden publicar productos con origen verificado.";
  if (/producto_coherencia_marca/.test(texto)) return "Un producto de marca necesita marca; uno genérico no puede tener marca.";
  if (/violates foreign key/.test(texto)) return "Hay datos relacionados que impiden esta operación.";
  return "No se pudo completar la operación. Probá de nuevo.";
}

export function codigoError(e: unknown): string | null {
  const texto = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  return /zm:([a-z_]+)/.exec(texto)?.[1] ?? null;
}
