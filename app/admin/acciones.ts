"use server";

import { createHash, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { clienteSesion, clienteServicio, sesionPanel } from "@/lib/supabase/servidor";
import { mensajeError } from "@/lib/errores";
import { pesosACentavos } from "@/lib/dinero";
import { productoFormulario, slugValido, TIPOS_DOCUMENTO, MIME_FOTOS, MIME_DOCUMENTOS, MAX_FOTO_BYTES, MAX_DOCUMENTO_BYTES } from "@/lib/validaciones";
import { detectarTipo, EXTENSION } from "@/lib/archivos";
import { crearSlug } from "@/lib/slug";
import { procesarPagoMp } from "@/lib/mercadopago/procesar";
import { pasarelaConfigurada, rpcDe } from "@/lib/mercadopago/servidor";
import { z } from "zod";

/**
 * Acciones del panel. Cada una usa la sesión del usuario: la base valida el rol (RLS y funciones).
 * Después de actuar vuelven a la página con un mensaje (?ok= o ?error=).
 */

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const vuelta = (f: FormData, defecto: string) => {
  const v = texto(f, "volver");
  return v.startsWith("/admin") ? v : defecto;
};
function conMensaje(ruta: string, tipo: "ok" | "error", mensaje: string): never {
  const sep = ruta.includes("?") ? "&" : "?";
  redirect(`${ruta.split("#")[0]}${sep}${tipo}=${encodeURIComponent(mensaje)}`);
}
async function exigirSesion() {
  const s = await sesionPanel();
  if (!s) redirect("/admin/login");
  return s;
}
const uuid = z.uuid();

// ---------------------------------------------------------------- sesión
export async function ingresar(form: FormData) {
  const sb = await clienteSesion();
  const { error } = await sb.auth.signInWithPassword({ email: texto(form, "email"), password: String(form.get("password") ?? "") });
  if (error) redirect("/admin/login?error=" + encodeURIComponent("Email o contraseña incorrectos."));
  const s = await sesionPanel();
  if (!s) {
    await sb.auth.signOut();
    redirect("/admin/login?error=" + encodeURIComponent("Tu usuario no tiene acceso al panel."));
  }
  redirect("/admin");
}

export async function salir() {
  const sb = await clienteSesion();
  await sb.auth.signOut();
  redirect("/admin/login");
}

// ---------------------------------------------------------------- productos
function leerProducto(form: FormData) {
  const nombre = texto(form, "nombre");
  return productoFormulario.safeParse({
    nombre,
    slug: texto(form, "slug") || crearSlug(nombre),
    category_id: texto(form, "category_id"),
    brand_id: texto(form, "brand_id") || null,
    modelo: texto(form, "modelo") || null,
    colorway: texto(form, "colorway") || null,
    descripcion: texto(form, "descripcion"),
    destacado: form.get("destacado") === "on",
  });
}

export async function crearProducto(form: FormData) {
  await exigirSesion();
  const datos = leerProducto(form);
  if (!datos.success) conMensaje("/admin/productos/nuevo", "error", datos.error.issues[0].message);
  const sb = await clienteSesion();
  const { data, error } = await sb.from("products").insert(datos.data).select("id").single();
  if (error) conMensaje("/admin/productos/nuevo", "error", mensajeError(error));
  // Talles iniciales elegidos en el alta.
  const talles = form.getAll("talles").map(String).filter((t) => uuid.safeParse(t).success);
  if (talles.length) await sb.from("product_variants").insert(talles.map((size_id) => ({ product_id: data.id, size_id })));
  const precio = pesosACentavos(texto(form, "precio"));
  if (precio) await sb.rpc("cambiar_precio_venta", { p_producto: data.id, p_precio_centavos: precio });
  revalidatePath("/admin/productos");
  conMensaje(`/admin/productos/${data.id}`, "ok", "Producto creado. Ahora cargá fotos, stock y la documentación de origen.");
}

export async function guardarProducto(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}`;
  const datos = leerProducto(form);
  if (!datos.success) conMensaje(ruta, "error", datos.error.issues[0].message);
  const { error } = await (await clienteSesion()).from("products").update(datos.data).eq("id", id);
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Datos guardados.");
}

export async function cambiarPublicacion(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}`;
  const accion = texto(form, "accion");
  const cambios = accion === "publicar" ? { activo: true, archivado: false }
    : accion === "ocultar" ? { activo: false }
    : accion === "archivar" ? { activo: false, archivado: true }
    : accion === "desarchivar" ? { archivado: false } : null;
  if (!cambios) conMensaje(ruta, "error", "Acción desconocida.");
  const { data, error } = await (await clienteSesion()).from("products").update(cambios).eq("id", id).select("id");
  if (error) conMensaje(ruta, "error", mensajeError(error));
  if (!data?.length) conMensaje(ruta, "error", "No tenés permiso para cambiar la publicación.");
  revalidatePath("/");
  conMensaje(ruta, "ok", accion === "publicar" ? "Publicado en la tienda." : accion === "ocultar" ? "Oculto de la tienda." : accion === "archivar" ? "Archivado." : "Desarchivado.");
}

export async function eliminarProducto(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const sb = await clienteSesion();
  const { data: fotos } = await sb.from("product_images").select("storage_path").eq("product_id", id);
  const { data, error } = await sb.from("products").delete().eq("id", id).select("id");
  if (error) conMensaje(`/admin/productos/${id}`, "error", mensajeError(error));
  if (!data?.length) conMensaje(`/admin/productos/${id}`, "error", "No tenés permiso para eliminar.");
  if (fotos?.length) await sb.storage.from("fotos-productos").remove(fotos.map((f) => f.storage_path));
  conMensaje("/admin/productos", "ok", "Producto eliminado.");
}

// ---------------------------------------------------------------- precio y costo
export async function cambiarPrecio(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#precio`;
  const c = pesosACentavos(texto(form, "precio"));
  if (!c) conMensaje(ruta, "error", "Escribí el precio en pesos, por ejemplo 89.990");
  const { error } = await (await clienteSesion()).rpc("cambiar_precio_venta", { p_producto: id, p_precio_centavos: c });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  revalidatePath("/");
  conMensaje(ruta, "ok", "Precio actualizado.");
}

export async function cambiarCosto(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#costo`;
  const c = pesosACentavos(texto(form, "costo"));
  if (c === null) conMensaje(ruta, "error", "Escribí el costo en pesos, por ejemplo 45.000");
  const { error } = await (await clienteSesion()).rpc("cambiar_costo", { p_producto: id, p_costo_centavos: c });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Costo actualizado.");
}

// ---------------------------------------------------------------- talles y stock
export async function agregarTalles(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#stock`;
  const talles = form.getAll("talles").map(String).filter((t) => uuid.safeParse(t).success);
  if (!talles.length) conMensaje(ruta, "error", "Elegí al menos un talle.");
  const { error } = await (await clienteSesion()).from("product_variants").insert(talles.map((size_id) => ({ product_id: id, size_id })));
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Talles agregados. Ahora cargá el stock.");
}

export async function ajustarStock(form: FormData) {
  await exigirSesion();
  const ruta = vuelta(form, "/admin/productos") + "#stock";
  const delta = Number.parseInt(texto(form, "delta"), 10);
  const signo = texto(form, "operacion") === "restar" ? -1 : 1;
  if (!Number.isInteger(delta) || delta <= 0) conMensaje(ruta, "error", "Indicá una cantidad mayor a cero.");
  const { error } = await (await clienteSesion()).rpc("ajustar_stock", {
    p_variante: texto(form, "variante"), p_delta: signo * delta, p_motivo: texto(form, "motivo"),
  });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  revalidatePath("/");
  conMensaje(ruta, "ok", "Stock actualizado.");
}

export async function activarTalle(form: FormData) {
  await exigirSesion();
  const ruta = vuelta(form, "/admin/productos") + "#stock";
  const { error } = await (await clienteSesion()).from("product_variants")
    .update({ activo: texto(form, "activo") === "true" }).eq("id", texto(form, "variante"));
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Talle actualizado.");
}

// ---------------------------------------------------------------- fotos
export async function subirFotos(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#fotos`;
  if (!uuid.safeParse(id).success) conMensaje("/admin/productos", "error", "Producto inválido.");
  const archivos = form.getAll("fotos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!archivos.length) conMensaje(ruta, "error", "Elegí al menos una foto.");
  if (archivos.length > 10) conMensaje(ruta, "error", "Subí hasta 10 fotos por vez.");
  const sb = await clienteSesion();
  const { count } = await sb.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", id);
  let orden = count ?? 0;
  const alt = texto(form, "alt");
  for (const archivo of archivos) {
    if (archivo.size > MAX_FOTO_BYTES) conMensaje(ruta, "error", `${archivo.name}: pesa más de 5 MB.`);
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const tipo = detectarTipo(bytes);
    if (!tipo || !(MIME_FOTOS as readonly string[]).includes(tipo)) conMensaje(ruta, "error", `${archivo.name}: solo JPG, PNG, WEBP o AVIF.`);
    const path = `${id}/${randomUUID()}.${EXTENSION[tipo]}`;
    const { error: e1 } = await sb.storage.from("fotos-productos").upload(path, bytes, { contentType: tipo, upsert: false });
    if (e1) conMensaje(ruta, "error", "No se pudo subir la foto: " + mensajeError(e1));
    const { error: e2 } = await sb.from("product_images").insert({ product_id: id, storage_path: path, alt_text: alt.slice(0, 200), orden, es_principal: orden === 0 });
    if (e2) {
      await sb.storage.from("fotos-productos").remove([path]);
      conMensaje(ruta, "error", mensajeError(e2));
    }
    orden += 1;
  }
  revalidatePath("/");
  conMensaje(ruta, "ok", archivos.length === 1 ? "Foto subida." : `${archivos.length} fotos subidas.`);
}

export async function editarFoto(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const foto = texto(form, "foto");
  const ruta = `/admin/productos/${id}#fotos`;
  const sb = await clienteSesion();
  const accion = texto(form, "accion");
  if (accion === "principal") {
    await sb.from("product_images").update({ es_principal: false }).eq("product_id", id).eq("es_principal", true);
    const { error } = await sb.from("product_images").update({ es_principal: true }).eq("id", foto);
    if (error) conMensaje(ruta, "error", mensajeError(error));
  } else if (accion === "borrar") {
    const { data, error } = await sb.from("product_images").delete().eq("id", foto).select("storage_path");
    if (error) conMensaje(ruta, "error", mensajeError(error));
    if (data?.[0]) await sb.storage.from("fotos-productos").remove([data[0].storage_path]);
  } else {
    const { error } = await sb.from("product_images").update({ alt_text: texto(form, "alt").slice(0, 200), orden: Number(texto(form, "orden")) || 0 }).eq("id", foto);
    if (error) conMensaje(ruta, "error", mensajeError(error));
  }
  revalidatePath("/");
  conMensaje(ruta, "ok", "Fotos actualizadas.");
}

// ---------------------------------------------------------------- documentos y origen
export async function subirDocumento(form: FormData) {
  const s = await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#origen`;
  if (s.rol !== "owner") conMensaje(ruta, "error", "Solo el dueño maneja la documentación de origen.");
  const tipoDoc = texto(form, "tipo");
  if (!(TIPOS_DOCUMENTO as readonly string[]).includes(tipoDoc)) conMensaje(ruta, "error", "Elegí el tipo de documento.");
  const archivo = form.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) conMensaje(ruta, "error", "Elegí el archivo.");
  if (archivo.size > MAX_DOCUMENTO_BYTES) conMensaje(ruta, "error", "El archivo pesa más de 10 MB.");
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const mime = detectarTipo(bytes);
  if (!mime || !(MIME_DOCUMENTOS as readonly string[]).includes(mime)) conMensaje(ruta, "error", "Solo PDF, JPG, PNG o WEBP.");
  const sesion = await clienteSesion();
  // Verificación del owner antes de tocar el bucket privado con la clave de servicio.
  const { data: esOwner } = await sesion.rpc("es_owner_activo");
  if (esOwner !== true) conMensaje(ruta, "error", "Solo el dueño maneja la documentación de origen.");
  const path = `${id}/${randomUUID()}.${EXTENSION[mime]}`;
  const servicio = clienteServicio();
  const { error: e1 } = await servicio.storage.from("documentos-origen").upload(path, bytes, { contentType: mime, upsert: false });
  if (e1) conMensaje(ruta, "error", "No se pudo guardar el archivo.");
  const reemplaza = texto(form, "reemplaza_a");
  const { error: e2 } = await sesion.from("product_documents").insert({
    product_id: id, tipo: tipoDoc, nombre_original: archivo.name.slice(0, 255), mime_type: mime, tamano_bytes: archivo.size,
    hash_sha256: createHash("sha256").update(bytes).digest("hex"), storage_path_privado: path,
    reemplaza_a: uuid.safeParse(reemplaza).success ? reemplaza : null,
  });
  if (e2) {
    await servicio.storage.from("documentos-origen").remove([path]);
    conMensaje(ruta, "error", mensajeError(e2));
  }
  conMensaje(ruta, "ok", "Documento guardado. Revisalo y aprobalo o rechazalo.");
}

export async function revisarDocumento(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#origen`;
  const { error } = await (await clienteSesion()).rpc("revisar_documento_origen", {
    p_documento: texto(form, "documento"), p_resultado: texto(form, "resultado"), p_nota: texto(form, "nota"),
  });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Revisión registrada.");
}

export async function borrarDocumento(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#origen`;
  const { data, error } = await (await clienteSesion()).from("product_documents").delete().eq("id", texto(form, "documento")).select("storage_path_privado");
  if (error) conMensaje(ruta, "error", mensajeError(error));
  if (data?.[0]) await clienteServicio().storage.from("documentos-origen").remove([data[0].storage_path_privado]);
  conMensaje(ruta, "ok", "Documento borrado.");
}

export async function cambiarSituacion(form: FormData) {
  await exigirSesion();
  const id = texto(form, "id");
  const ruta = `/admin/productos/${id}#origen`;
  const { error } = await (await clienteSesion()).rpc("cambiar_situacion_origen", {
    p_producto: id, p_nueva: texto(form, "situacion"), p_nota: texto(form, "nota"),
  });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  revalidatePath("/");
  conMensaje(ruta, "ok", "Situación de origen actualizada.");
}

// ---------------------------------------------------------------- pedidos
export async function accionPedido(form: FormData) {
  await exigirSesion();
  const id = texto(form, "pedido");
  const ruta = `/admin/pedidos/${id}`;
  const sb = await clienteSesion();
  const accion = texto(form, "accion");
  const { error } =
    accion === "confirmar" ? await sb.rpc("confirmar_pedido_manual", { p_pedido: id })
    : accion === "cancelar" ? await sb.rpc("cancelar_pedido", { p_pedido: id, p_motivo: texto(form, "motivo") })
    : accion === "nota" ? await sb.rpc("guardar_nota_pedido", { p_pedido: id, p_nota: texto(form, "nota") })
    : ["preparando", "enviado", "entregado"].includes(accion) ? await sb.rpc("cambiar_estado_logistico", { p_pedido: id, p_estado: accion })
    : { error: { message: "accion" } };
  if (error) conMensaje(ruta, "error", mensajeError(error));
  revalidatePath("/admin/pedidos");
  conMensaje(ruta, "ok", "Pedido actualizado.");
}

// ---------------------------------------------------------------- pagos para revisar
export async function reactivarPedido(form: FormData) {
  await exigirSesion();
  const pedido = texto(form, "pedido");
  const ruta = "/admin/pagos";
  const sesion = await clienteSesion();
  const { data: esOwner } = await sesion.rpc("es_owner_activo");
  if (esOwner !== true) conMensaje(ruta, "error", "Solo el dueño puede reactivar pagos.");
  const pasarela = pasarelaConfigurada();
  if (!pasarela) conMensaje(ruta, "error", "Mercado Pago no está configurado.");
  // Verificación previa contra la API oficial (5.7.2): actualiza payments.verificado_en.
  const servicio = clienteServicio();
  const { data: pago } = await servicio.from("payments").select("referencia_externa")
    .eq("order_id", pedido).eq("es_tardio", true).eq("resolucion_tardia", "pendiente").order("creado_en", { ascending: false }).limit(1).maybeSingle();
  if (!pago) conMensaje(ruta, "error", "Este pedido no tiene un pago tardío pendiente.");
  try {
    await procesarPagoMp(pago.referencia_externa, "reactivacion", pasarela, rpcDe(servicio));
  } catch {
    conMensaje(ruta, "error", "No pudimos consultar el pago en Mercado Pago. Probá de nuevo.");
  }
  const { data, error } = await sesion.rpc("reactivar_pedido_tardio", { p_pedido: pedido });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  const r = data as { resultado: string; faltantes?: { talle: string; producto: string }[] };
  const textos: Record<string, string> = {
    reactivado: "Pedido reactivado: quedó pagado y con su stock reservado.",
    sin_stock: "No hay stock para reactivarlo. Podés ajustar el stock y reintentar, o reembolsar en Mercado Pago y registrarlo.",
    producto_no_disponible: "Algún producto ya no está publicado. No se reactivó.",
    pago_no_valido: "Mercado Pago ya no muestra el pago como aprobado o los datos no coinciden. No se reactivó.",
    ya_resuelto: "Este pedido ya estaba resuelto.",
  };
  conMensaje(ruta, r.resultado === "reactivado" ? "ok" : "error", textos[r.resultado] ?? r.resultado);
}

export async function registrarReembolso(form: FormData) {
  await exigirSesion();
  const { data, error } = await (await clienteSesion()).rpc("registrar_reembolso_tardio", {
    p_pedido: texto(form, "pedido"), p_referencia: texto(form, "referencia"),
  });
  if (error) conMensaje("/admin/pagos", "error", mensajeError(error));
  conMensaje("/admin/pagos", "ok", (data as { resultado: string }).resultado === "reembolsado" ? "Reembolso registrado. El pedido quedó cancelado." : "Ya estaba resuelto.");
}

export async function resolverCaso(form: FormData) {
  await exigirSesion();
  const { error } = await (await clienteSesion()).rpc("resolver_caso_pago", {
    p_pago: texto(form, "pago"), p_nota: texto(form, "nota"), p_referencia_reembolso: texto(form, "referencia") || null,
  });
  if (error) conMensaje("/admin/pagos", "error", mensajeError(error));
  conMensaje("/admin/pagos", "ok", "Caso resuelto.");
}

// ---------------------------------------------------------------- usuarios
export async function crearUsuario(form: FormData) {
  await exigirSesion();
  const ruta = "/admin/usuarios";
  const sesion = await clienteSesion();
  const { data: esOwner } = await sesion.rpc("es_owner_activo");
  if (esOwner !== true) conMensaje(ruta, "error", "Solo el dueño crea usuarios.");
  const email = texto(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!z.email().safeParse(email).success) conMensaje(ruta, "error", "Email no válido.");
  if (password.length < 10) conMensaje(ruta, "error", "La contraseña temporal debe tener al menos 10 caracteres.");
  const { data, error } = await clienteServicio().auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) conMensaje(ruta, "error", "No se pudo crear la cuenta (¿ya existe ese email?).");
  const { error: e2 } = await sesion.rpc("asignar_rol_usuario", {
    p_perfil: data.user.id, p_nombre: texto(form, "nombre"), p_rol: texto(form, "rol"), p_activo: true,
  });
  if (e2) conMensaje(ruta, "error", mensajeError(e2));
  conMensaje(ruta, "ok", "Usuario creado. Pasale el email y la contraseña temporal en persona.");
}

export async function cambiarRol(form: FormData) {
  await exigirSesion();
  const { error } = await (await clienteSesion()).rpc("asignar_rol_usuario", {
    p_perfil: texto(form, "perfil"), p_nombre: texto(form, "nombre"), p_rol: texto(form, "rol"), p_activo: form.get("activo") === "on",
  });
  if (error) conMensaje("/admin/usuarios", "error", mensajeError(error));
  conMensaje("/admin/usuarios", "ok", "Usuario actualizado.");
}

// ---------------------------------------------------------------- configuración, marcas, categorías, talles
export async function guardarConfiguracion(form: FormData) {
  await exigirSesion();
  const ruta = "/admin/configuracion";
  const whatsapp = texto(form, "whatsapp_numero").replace(/\D/g, "");
  if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 15)) conMensaje(ruta, "error", "El WhatsApp va con código de país, por ejemplo 5491112345678.");
  const num = (k: string) => Number.parseInt(texto(form, k), 10);
  const { data, error } = await (await clienteSesion()).from("configuracion").update({
    nombre_tienda: texto(form, "nombre_tienda") || "Zapatillas Munro",
    whatsapp_numero: whatsapp || null,
    reserva_web_minutos: num("reserva_web_minutos"),
    reserva_whatsapp_horas: num("reserva_whatsapp_horas"),
    verificacion_pago_minutos: num("verificacion_pago_minutos"),
    compra_web_habilitada: form.get("compra_web_habilitada") === "on",
    exigir_origen_verificado: form.get("exigir_origen_verificado") === "on",
    texto_envios: texto(form, "texto_envios"),
    texto_privacidad: texto(form, "texto_privacidad") || null,
    texto_terminos: texto(form, "texto_terminos") || null,
    texto_garantia: texto(form, "texto_garantia") || null,
  }).eq("id", 1).select("id");
  if (error) conMensaje(ruta, "error", mensajeError(error));
  if (!data?.length) conMensaje(ruta, "error", "Solo el dueño cambia la configuración.");
  revalidatePath("/");
  conMensaje(ruta, "ok", "Configuración guardada.");
}

export async function guardarMarca(form: FormData) {
  await exigirSesion();
  const ruta = "/admin/configuracion#marcas";
  const nombre = texto(form, "nombre");
  const slug = slugValido.safeParse(crearSlug(nombre));
  if (nombre.length < 2 || !slug.success) conMensaje(ruta, "error", "Escribí el nombre de la marca.");
  const sb = await clienteSesion();
  const id = texto(form, "marca");
  const { error } = id
    ? await sb.from("brands").update({ nombre, slug: slug.data }).eq("id", id)
    : await sb.from("brands").insert({ nombre, slug: slug.data });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Marca guardada.");
}

export async function guardarCategoria(form: FormData) {
  await exigirSesion();
  const ruta = "/admin/configuracion#categorias";
  const nombre = texto(form, "nombre");
  const slug = slugValido.safeParse(crearSlug(nombre));
  if (nombre.length < 2 || !slug.success) conMensaje(ruta, "error", "Escribí el nombre de la categoría.");
  const sb = await clienteSesion();
  const id = texto(form, "categoria");
  const orden = Number.parseInt(texto(form, "orden"), 10) || 0;
  const { error } = id
    ? await sb.from("categories").update({ nombre, slug: slug.data, orden }).eq("id", id)
    : await sb.from("categories").insert({ nombre, slug: slug.data, orden });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Categoría guardada.");
}

export async function borrarCatalogo(form: FormData) {
  await exigirSesion();
  const tabla = texto(form, "tabla") === "brands" ? "brands" : "categories";
  const ruta = `/admin/configuracion#${tabla === "brands" ? "marcas" : "categorias"}`;
  const { error } = await (await clienteSesion()).from(tabla).delete().eq("id", texto(form, "registro"));
  if (error) conMensaje(ruta, "error", "No se puede borrar: hay productos que la usan.");
  conMensaje(ruta, "ok", "Borrado.");
}

export async function agregarTalle(form: FormData) {
  await exigirSesion();
  const ruta = "/admin/configuracion#talles";
  const codigo = texto(form, "codigo");
  const sistema = texto(form, "sistema");
  if (!/^[0-9]{1,2}([.,]5)?$/.test(codigo) || !["AR", "EU", "US"].includes(sistema)) conMensaje(ruta, "error", "Talle no válido (ejemplo: 40 o 40,5).");
  const { error } = await (await clienteSesion()).from("sizes").insert({ codigo: codigo.replace(".", ","), sistema, orden: Math.round(Number(codigo.replace(",", ".")) * 10) });
  if (error) conMensaje(ruta, "error", mensajeError(error));
  conMensaje(ruta, "ok", "Talle agregado.");
}

// ---------------------------------------------------------------- importación masiva de fotos
export type ResultadoImportacion = { ok: true; id: string; nombre: string } | { ok: false; error: string };

/**
 * Crea un producto oculto (borrador) por cada foto, con la foto como principal.
 * Lo llama el importador del panel de a una foto por vez, así no hay límite de tamaño por envío.
 * El producto nace "pendiente" de origen y sin precio: el owner completa precio, talles y comprobante después.
 */
export async function importarFoto(form: FormData): Promise<ResultadoImportacion> {
  const s = await sesionPanel();
  if (!s || s.rol !== "owner") return { ok: false, error: "Solo el dueño puede importar fotos." };
  const categoria = texto(form, "category_id");
  const marca = texto(form, "brand_id");
  const base = texto(form, "base").slice(0, 80) || "Zapatilla";
  const numero = Number(texto(form, "numero")) || 1;
  const archivo = form.get("foto");
  if (!uuid.safeParse(categoria).success) return { ok: false, error: "Elegí una sección." };
  if (marca && !uuid.safeParse(marca).success) return { ok: false, error: "Marca inválida." };
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Falta la foto." };
  if (archivo.size > MAX_FOTO_BYTES) return { ok: false, error: `${archivo.name}: pesa más de 5 MB.` };
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const tipo = detectarTipo(bytes);
  if (!tipo || !(MIME_FOTOS as readonly string[]).includes(tipo)) return { ok: false, error: `${archivo.name}: solo JPG, PNG, WEBP o AVIF.` };

  const sb = await clienteSesion();
  const nombre = `${base} ${numero}`.slice(0, 120);
  const slug = `${crearSlug(nombre)}-${randomUUID().slice(0, 6)}`;
  const { data: prod, error: e0 } = await sb.from("products")
    .insert({ nombre, slug, category_id: categoria, brand_id: marca || null, descripcion: "" })
    .select("id").single();
  if (e0) return { ok: false, error: mensajeError(e0) };
  const path = `${prod.id}/${randomUUID()}.${EXTENSION[tipo]}`;
  const { error: e1 } = await sb.storage.from("fotos-productos").upload(path, bytes, { contentType: tipo, upsert: false });
  if (e1) {
    await sb.from("products").delete().eq("id", prod.id);
    return { ok: false, error: "No se pudo subir la foto: " + mensajeError(e1) };
  }
  const { error: e2 } = await sb.from("product_images").insert({ product_id: prod.id, storage_path: path, alt_text: nombre.slice(0, 200), orden: 0, es_principal: true });
  if (e2) {
    await sb.storage.from("fotos-productos").remove([path]);
    await sb.from("products").delete().eq("id", prod.id);
    return { ok: false, error: mensajeError(e2) };
  }
  return { ok: true, id: prod.id, nombre };
}

export async function terminarImportacion() {
  revalidatePath("/admin/productos");
}

// ---------------------------------------------------------------- edición de a muchas
const MAX_MASIVO = 60;

/** Aplica una acción a varios productos marcados en la lista. La base valida el rol en cada paso. */
export async function accionMasiva(form: FormData) {
  await exigirSesion();
  const ruta = vuelta(form, "/admin/productos");
  const ids = [...new Set(form.getAll("ids").map(String).filter((t) => uuid.safeParse(t).success))];
  if (!ids.length) conMensaje(ruta, "error", "Marcá al menos una zapatilla.");
  if (ids.length > MAX_MASIVO) conMensaje(ruta, "error", `Podés cambiar hasta ${MAX_MASIVO} a la vez.`);
  const accion = texto(form, "accion");
  const sb = await clienteSesion();

  if (accion === "precio") {
    const c = pesosACentavos(texto(form, "precio"));
    if (!c) conMensaje(ruta, "error", "Escribí el precio en pesos, por ejemplo 89.990");
    let hechos = 0;
    let primerError = "";
    for (const id of ids) {
      const { error } = await sb.rpc("cambiar_precio_venta", { p_producto: id, p_precio_centavos: c });
      if (error) primerError ||= mensajeError(error); else hechos++;
    }
    revalidatePath("/");
    if (!hechos) conMensaje(ruta, "error", primerError || "No se pudo cambiar el precio.");
    conMensaje(ruta, "ok", `Precio puesto en ${hechos} de ${ids.length}.${primerError ? ` Las otras: ${primerError}` : ""}`);
  }

  if (accion === "stock") {
    const talle = texto(form, "talle");
    const cantidad = Number.parseInt(texto(form, "cantidad"), 10);
    if (!uuid.safeParse(talle).success) conMensaje(ruta, "error", "Elegí el talle.");
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 1000) conMensaje(ruta, "error", "Indicá cuántos pares sumar (de 1 a 1000).");
    // Crea el talle en las que no lo tienen y después suma el stock.
    const { data: existentes } = await sb.from("product_variants").select("id, product_id").eq("size_id", talle).in("product_id", ids);
    const tienen = new Set((existentes ?? []).map((v) => v.product_id as string));
    const faltan = ids.filter((id) => !tienen.has(id));
    if (faltan.length) {
      const { error } = await sb.from("product_variants").insert(faltan.map((product_id) => ({ product_id, size_id: talle })));
      if (error) conMensaje(ruta, "error", mensajeError(error));
    }
    const { data: variantes } = await sb.from("product_variants").select("id").eq("size_id", talle).in("product_id", ids);
    let hechos = 0;
    let primerError = "";
    for (const v of variantes ?? []) {
      const { error } = await sb.rpc("ajustar_stock", { p_variante: v.id, p_delta: cantidad, p_motivo: "Carga de a muchas desde la lista" });
      if (error) primerError ||= mensajeError(error); else hechos++;
    }
    revalidatePath("/");
    if (!hechos) conMensaje(ruta, "error", primerError || "No se pudo cargar el stock.");
    conMensaje(ruta, "ok", `Stock sumado en ${hechos} de ${ids.length}.${primerError ? ` Las otras: ${primerError}` : ""}`);
  }

  if (accion === "publicar" || accion === "ocultar") {
    const { data: conf } = await sb.from("configuracion").select("exigir_origen_verificado").eq("id", 1).single();
    const exige = conf?.exigir_origen_verificado !== false;
    let q = sb.from("products").update({ activo: accion === "publicar" }).in("id", ids).eq("archivado", false);
    if (accion === "publicar") q = q.in("situacion_origen", exige ? ["marca_verificada", "generico_legitimo"] : ["marca_verificada", "generico_legitimo", "pendiente"]);
    const { data, error } = await q.select("id");
    if (error) conMensaje(ruta, "error", mensajeError(error));
    revalidatePath("/");
    const n = data?.length ?? 0;
    if (accion === "ocultar") conMensaje(ruta, "ok", `${n} ocultas de la tienda.`);
    const motivo = exige ? "falta verificar el origen" : "están archivadas o con el origen rechazado";
    if (!n) conMensaje(ruta, "error", `Ninguna se pudo publicar: ${motivo}.`);
    conMensaje(ruta, "ok", `${n} publicadas.${n < ids.length ? ` ${ids.length - n} quedaron ocultas porque ${motivo}.` : ""}`);
  }

  conMensaje(ruta, "error", "Acción desconocida.");
}

// ---------------------------------------------------------------- papel de origen por tanda
/** Sube un papel una sola vez y lo comparte con todas las zapatillas marcadas. Queda pendiente de revisión. */
export async function papelParaMarcadas(form: FormData) {
  const s = await exigirSesion();
  const ruta = vuelta(form, "/admin/productos");
  if (s.rol !== "owner") conMensaje(ruta, "error", "Solo el dueño maneja la documentación de origen.");
  const ids = [...new Set(form.getAll("ids").map(String).filter((t) => uuid.safeParse(t).success))];
  if (!ids.length) conMensaje(ruta, "error", "Marcá al menos una zapatilla.");
  if (ids.length > MAX_MASIVO) conMensaje(ruta, "error", `Podés marcar hasta ${MAX_MASIVO} a la vez.`);
  const sesion = await clienteSesion();
  const existente = texto(form, "papel");

  if (existente) {
    if (!uuid.safeParse(existente).success) conMensaje(ruta, "error", "Elegí un papel de la lista.");
    const { data: n, error } = await sesion.rpc("compartir_documento_origen", { p_documento: existente, p_productos: ids });
    if (error) conMensaje(ruta, "error", mensajeError(error));
    conMensaje(ruta, "ok", `Papel agregado a ${n ?? 0} zapatillas. Si ya está aprobado, ahora podés verificarles el origen.`);
  }

  const tipoDoc = texto(form, "tipo");
  if (!(TIPOS_DOCUMENTO as readonly string[]).includes(tipoDoc)) conMensaje(ruta, "error", "Elegí el tipo de papel.");
  const archivo = form.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) conMensaje(ruta, "error", "Elegí el archivo del papel, o uno ya cargado de la lista.");
  if (archivo.size > MAX_DOCUMENTO_BYTES) conMensaje(ruta, "error", "El archivo pesa más de 10 MB.");
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const mime = detectarTipo(bytes);
  if (!mime || !(MIME_DOCUMENTOS as readonly string[]).includes(mime)) conMensaje(ruta, "error", "Solo PDF, JPG, PNG o WEBP.");
  const { data: esOwner } = await sesion.rpc("es_owner_activo");
  if (esOwner !== true) conMensaje(ruta, "error", "Solo el dueño maneja la documentación de origen.");
  const [principal, ...resto] = ids;
  const path = `${principal}/${randomUUID()}.${EXTENSION[mime]}`;
  const servicio = clienteServicio();
  const { error: e1 } = await servicio.storage.from("documentos-origen").upload(path, bytes, { contentType: mime, upsert: false });
  if (e1) conMensaje(ruta, "error", "No se pudo guardar el archivo.");
  const { data: doc, error: e2 } = await sesion.from("product_documents").insert({
    product_id: principal, tipo: tipoDoc, nombre_original: archivo.name.slice(0, 255), mime_type: mime, tamano_bytes: archivo.size,
    hash_sha256: createHash("sha256").update(bytes).digest("hex"), storage_path_privado: path,
  }).select("id").single();
  if (e2 || !doc) {
    await servicio.storage.from("documentos-origen").remove([path]);
    conMensaje(ruta, "error", e2 ? mensajeError(e2) : "No se pudo guardar el papel.");
  }
  if (resto.length) {
    const { error: e3 } = await sesion.rpc("compartir_documento_origen", { p_documento: doc.id, p_productos: resto });
    if (e3) conMensaje(`/admin/productos/${principal}#origen`, "error", `El papel quedó guardado en esta zapatilla, pero no se pudo compartir: ${mensajeError(e3)}`);
  }
  conMensaje(`/admin/productos/${principal}#origen`, "ok", `Papel guardado para ${ids.length} zapatillas. Revisalo acá y aprobalo una sola vez; después verificá el origen de las marcadas desde la lista.`);
}

/** Verifica el origen de todas las marcadas. La base exige un papel aprobado propio o compartido. */
export async function verificarMarcadas(form: FormData) {
  const s = await exigirSesion();
  const ruta = vuelta(form, "/admin/productos");
  if (s.rol !== "owner") conMensaje(ruta, "error", "Solo el dueño verifica el origen.");
  const ids = [...new Set(form.getAll("ids").map(String).filter((t) => uuid.safeParse(t).success))];
  if (!ids.length) conMensaje(ruta, "error", "Marcá al menos una zapatilla.");
  if (ids.length > MAX_MASIVO) conMensaje(ruta, "error", `Podés marcar hasta ${MAX_MASIVO} a la vez.`);
  const situacion = texto(form, "situacion");
  if (!["marca_verificada", "generico_legitimo"].includes(situacion)) conMensaje(ruta, "error", "Elegí cómo verificarlas.");
  const sb = await clienteSesion();
  let hechos = 0;
  let primerError = "";
  for (const id of ids) {
    const { error } = await sb.rpc("cambiar_situacion_origen", { p_producto: id, p_nueva: situacion, p_nota: "Verificada por tanda con papel aprobado" });
    if (error) primerError ||= mensajeError(error); else hechos++;
  }
  revalidatePath("/");
  if (!hechos) conMensaje(ruta, "error", primerError || "No se pudo verificar el origen.");
  conMensaje(ruta, "ok", `Origen verificado en ${hechos} de ${ids.length}.${primerError ? ` Las otras: ${primerError}` : ""} Ya las podés publicar.`);
}
