// Pruebas obligatorias de la Parte 1, sección 7.6 (criterio de aceptación de la etapa 1).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin, clave, cliente, como, crearProducto, crearProductoPublicado, crearUsuario, falla, habilitarCompraWeb,
  pool, q, subirDocumento, superPool,
} from "./helpers";

let owner: string;
let ventas: string;
let stock: string;
let otro: string;

beforeAll(async () => {
  owner = await crearUsuario("owner");
  ventas = await crearUsuario("ventas");
  stock = await crearUsuario("stock");
  otro = await crearUsuario(null);
  await habilitarCompraWeb(owner);
});
afterAll(async () => { await pool.end(); await superPool.end(); });

describe("7.6 · bloqueo técnico de publicación", () => {
  it("1. un visitante anónimo no ve productos pendientes, rechazados, inactivos ni archivados", async () => {
    const pendiente = await crearProducto(owner);
    const { producto: publicado } = await crearProductoPublicado(owner);
    const { producto: archivado } = await crearProductoPublicado(owner);
    await q("authenticated", owner, "update public.products set activo = false, archivado = true where id = $1", [archivado]);
    const { producto: inactivo } = await crearProductoPublicado(owner);
    await q("authenticated", owner, "update public.products set activo = false where id = $1", [inactivo]);
    const rechazado = await crearProducto(owner);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'rechazado', 'Imita una marca')", [rechazado]);

    const vistos = (await q<{ id: string }>("anon", null, "select id from public.products")).map((r) => r.id);
    expect(vistos).toContain(publicado);
    for (const oculto of [pendiente, archivado, inactivo, rechazado]) expect(vistos).not.toContain(oculto);

    const catalogo = (await q<{ id: string }>("anon", null, "select id from public.vista_catalogo")).map((r) => r.id);
    expect(catalogo).toContain(publicado);
    for (const oculto of [pendiente, archivado, inactivo, rechazado]) expect(catalogo).not.toContain(oculto);
  });

  it("2. anon y usuarios que no son owner no pueden cambiar situacion_origen (tabla ni función)", async () => {
    const p = await crearProducto(owner);
    expect(await falla(q("anon", null, "update public.products set situacion_origen = 'generico_legitimo' where id = $1", [p])))
      .toMatch(/permission denied/);
    expect(await falla(q("anon", null, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'nota larga')", [p])))
      .toMatch(/permission denied/);
    for (const u of [ventas, stock, otro]) {
      expect(await falla(q("authenticated", u, "update public.products set situacion_origen = 'generico_legitimo' where id = $1", [p])))
        .toMatch(/permission denied/);
      expect(await falla(q("authenticated", u, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'nota larga')", [p])))
        .toMatch(/zm:no_autorizado/);
    }
  });

  it("3. el owner no puede cambiar la situación escribiendo la tabla, ni con la función sin documentos aprobados o sin nota", async () => {
    const p = await crearProducto(owner);
    expect(await falla(q("authenticated", owner, "update public.products set situacion_origen = 'generico_legitimo' where id = $1", [p])))
      .toMatch(/permission denied/);
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Origen ok')", [p])))
      .toMatch(/zm:faltan_documentos_generico/);
    // Documento subido pero sin aprobar: tampoco alcanza.
    await subirDocumento(owner, p, "declaracion_origen");
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Origen ok')", [p])))
      .toMatch(/zm:faltan_documentos_generico/);
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', '')", [p])))
      .toMatch(/zm:nota_obligatoria/);
    // Marca verificada sin marca ni documento de marca.
    const conMarca = await crearProducto(owner, { marca: true });
    const d = await subirDocumento(owner, conMarca, "declaracion_origen");
    await q("authenticated", owner, "select public.revisar_documento_origen($1, 'aprobado', 'Visto')", [d]);
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'marca_verificada', 'Origen ok')", [conMarca])))
      .toMatch(/zm:faltan_documentos_marca/);
    // Genérico con marca: lo impide la restricción de coherencia.
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Origen ok')", [conMarca])))
      .toMatch(/producto_coherencia_marca/);
    // Con factura aprobada sí puede pasar a marca verificada.
    const f = await subirDocumento(owner, conMarca, "factura");
    await q("authenticated", owner, "select public.revisar_documento_origen($1, 'aprobado', 'Factura del importador')", [f]);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'marca_verificada', 'Factura revisada')", [conMarca]);
    const r = await admin<{ situacion_origen: string }>("select situacion_origen from public.products where id = $1", [conMarca]);
    expect(r[0].situacion_origen).toBe("marca_verificada");
  });

  it("4. activar un producto pendiente o rechazado falla, también con la clave de servicio y por SQL directo", async () => {
    const p = await crearProducto(owner);
    expect(await falla(q("authenticated", owner, "update public.products set activo = true where id = $1", [p])))
      .toMatch(/origen_no_verificado/);
    // La clave de servicio no tiene UPDATE directo sobre tablas.
    expect(await falla(q("service_role", null, "update public.products set activo = true where id = $1", [p])))
      .toMatch(/permission denied/);
    // SQL directo con el administrador de la base: la restricción CHECK se aplica igual.
    expect(await falla(admin("update public.products set activo = true where id = $1", [p]))).toMatch(/origen_no_verificado/);
    expect(await falla(admin(
      "insert into public.products (category_id, nombre, slug, activo) select id, 'X', 'x-directo', true from public.categories limit 1",
    ))).toMatch(/origen_no_verificado/);
    const rech = await crearProducto(owner);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'rechazado', 'Réplica detectada')", [rech]);
    expect(await falla(admin("update public.products set activo = true where id = $1", [rech]))).toMatch(/origen_no_verificado/);
  });

  it("5. la clave de servicio y el SQL directo no pueden cambiar la situación de origen", async () => {
    const p = await crearProducto(owner);
    expect(await falla(q("service_role", null, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'nota larga')", [p])))
      .toMatch(/permission denied/);
    expect(await falla(admin("update public.products set situacion_origen = 'generico_legitimo' where id = $1", [p])))
      .toMatch(/zm:situacion_solo_por_funcion/);
    expect(await falla(admin(
      "insert into public.products (category_id, nombre, slug, situacion_origen) select id, 'X', 'x-directo-2', 'generico_legitimo' from public.categories limit 1",
    ))).toMatch(/zm:situacion_inicial_invalida/);
  });

  it("6. ventas y stock no pueden llamar a las funciones de aprobación ni de revisión", async () => {
    const p = await crearProducto(owner);
    const d = await subirDocumento(owner, p, "declaracion_origen");
    for (const u of [ventas, stock]) {
      expect(await falla(q("authenticated", u, "select public.revisar_documento_origen($1, 'aprobado', 'nota')", [d])))
        .toMatch(/zm:no_autorizado/);
      expect(await falla(q("authenticated", u, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'nota larga')", [p])))
        .toMatch(/zm:no_autorizado/);
      expect(await q("authenticated", u, "select id from public.product_documents where product_id = $1", [p])).toHaveLength(0);
    }
  });

  it("7. un producto rechazado no pasa directo a una situación publicable", async () => {
    const p = await crearProducto(owner);
    const d = await subirDocumento(owner, p, "declaracion_origen");
    await q("authenticated", owner, "select public.revisar_documento_origen($1, 'aprobado', 'nota')", [d]);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'rechazado', 'Hay dudas')", [p]);
    expect(await falla(q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Ahora sí')", [p])))
      .toMatch(/zm:rechazado_requiere_nueva_revision/);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'pendiente', 'Nueva revisión')", [p]);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Revisión completa')", [p]);
  });

  it("8. no se edita ni borra un documento revisado, ni el último aprobado de un producto publicable", async () => {
    const { producto } = await crearProductoPublicado(owner);
    const docs = await admin<{ id: string }>("select id from public.product_documents where product_id = $1", [producto]);
    const d = docs[0].id;
    expect(await falla(q("authenticated", owner, "delete from public.product_documents where id = $1", [d])))
      .toMatch(/zm:documento_revisado_inmutable/);
    expect(await falla(q("authenticated", owner, "update public.product_documents set nombre_original = 'otro' where id = $1", [d])))
      .toMatch(/permission denied/);
    expect(await falla(admin("update public.product_documents set nombre_original = 'otro' where id = $1", [d])))
      .toMatch(/zm:documento_revisado_inmutable/);
    expect(await falla(admin("delete from public.product_documents where id = $1", [d])))
      .toMatch(/zm:documento_revisado_inmutable/);
    expect(await falla(q("authenticated", owner, "select public.revisar_documento_origen($1, 'rechazado', 'cambio de idea')", [d])))
      .toMatch(/zm:documento_revisado_inmutable/);
    // Un documento no puede insertarse ya aprobado.
    expect(await falla(admin(
      `insert into public.product_documents (product_id, tipo, nombre_original, mime_type, tamano_bytes, hash_sha256, storage_path_privado, estado_revision, revisado_por, revisado_en, subido_por)
       values ($1, 'factura', 'x.pdf', 'application/pdf', 1, $2, 'x/aprobado.pdf', 'aprobado', $3, now(), $3)`,
      [producto, "b".repeat(64), owner],
    ))).toMatch(/zm:(sin_sesion|documento_nace_pendiente)/);
    // Un documento pendiente sí se puede borrar.
    const pendiente = await subirDocumento(owner, producto, "otro");
    await q("authenticated", owner, "delete from public.product_documents where id = $1", [pendiente]);
  });

  it("9. los documentos del bucket privado no son accesibles fuera del servidor", async () => {
    await superPool.query("insert into storage.objects (bucket_id, name) values ('documentos-origen', 'prueba/doc.pdf')");
    for (const [rol, u] of [["anon", null], ["authenticated", owner], ["authenticated", ventas]] as const) {
      expect(await q(rol, u, "select name from storage.objects where bucket_id = 'documentos-origen'")).toHaveLength(0);
      expect(await falla(q(rol, u, "insert into storage.objects (bucket_id, name) values ('documentos-origen', 'intruso.pdf')")))
        .toMatch(/row-level security/);
    }
    const bucket = await admin<{ public: boolean }>("select public from storage.buckets where id = 'documentos-origen'");
    expect(bucket[0].public).toBe(false);
    // Los enlaces firmados (duración y vencimiento) los emite Supabase Storage: se prueban contra un Supabase real
    // (pendiente en docs/PENDIENTES.md).
  });

  it("10. cada cambio exitoso queda en audit_log y el registro no se puede editar ni borrar", async () => {
    const { producto } = await crearProductoPublicado(owner);
    const filas = await q<{ accion: string; usuario_id: string; datos: { nota?: string; documentos_aprobados?: string[] } }>(
      "authenticated", owner,
      "select accion, usuario_id, datos from public.audit_log where entidad_id = $1 order by id", [producto]);
    const cambio = filas.find((f) => f.accion === "situacion_origen_cambiada");
    expect(cambio?.usuario_id).toBe(owner);
    expect(cambio?.datos.nota).toBe("Origen verificado");
    expect(cambio?.datos.documentos_aprobados?.length).toBe(1);
    const docs = await q<{ accion: string }>("authenticated", owner,
      "select accion from public.audit_log where entidad = 'product_documents' and datos->>'producto' = $1", [producto]);
    expect(docs.map((d) => d.accion)).toEqual(expect.arrayContaining(["documento_subido", "documento_revisado"]));
    expect(await falla(q("authenticated", owner, "update public.audit_log set accion = 'x'"))).toMatch(/permission denied/);
    expect(await falla(q("authenticated", owner, "delete from public.audit_log"))).toMatch(/permission denied/);
    expect(await falla(admin("update public.audit_log set accion = 'x' where entidad_id = $1", [producto])))
      .toMatch(/zm:registro_inmutable/);
    expect(await falla(admin("delete from public.audit_log where entidad_id = $1", [producto]))).toMatch(/zm:registro_inmutable/);
    expect(await falla(admin("truncate public.audit_log"))).toMatch(/zm:registro_inmutable/);
    // Ventas no ve la auditoría.
    expect(await q("authenticated", ventas, "select id from public.audit_log")).toHaveLength(0);
  });

  it("11. existen y están habilitadas todas las protecciones (prueba de despliegue)", async () => {
    const r = await admin<{ problema: string }>(await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("../../supabase/verificar-protecciones.sql", import.meta.url), "utf8")));
    expect(r.map((x) => x.problema)).toEqual([]);
  });

  it("12. un producto despublicado que estaba en un carrito no se puede reservar", async () => {
    const { producto, variantes } = await crearProductoPublicado(owner);
    await q("authenticated", owner, "update public.products set activo = false where id = $1", [producto]);
    const err = await falla(q("service_role", null, "select public.crear_pedido_con_reserva('web', $1, $2, $3)",
      [JSON.stringify([{ variante_id: variantes["40"], cantidad: 1 }]), JSON.stringify(cliente), clave()]));
    expect(err).toMatch(/zm:producto_no_disponible/);
    // Igual si vuelve a pendiente (se despublica en la misma operación).
    const otroP = await crearProductoPublicado(owner);
    await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'pendiente', 'Revisar de nuevo')", [otroP.producto]);
    const activo = await admin<{ activo: boolean }>("select activo from public.products where id = $1", [otroP.producto]);
    expect(activo[0].activo).toBe(false);
    expect(await falla(como("service_role", null, (c) => c.query(
      "select public.crear_pedido_con_reserva('web', $1, $2, $3)",
      [JSON.stringify([{ variante_id: otroP.variantes["40"], cantidad: 1 }]), JSON.stringify(cliente), clave()],
    )))).toMatch(/zm:producto_no_disponible/);
  });
});
