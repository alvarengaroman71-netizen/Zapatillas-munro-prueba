// Pruebas obligatorias de la Parte 1, sección 8.7.4 (funciones SECURITY DEFINER).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, crearProducto, crearUsuario, falla, pool, q, superPool } from "./helpers";

type Funcion = { esquema: string; nombre: string; oid: number; firma: string; cuerpo: string; argumentos: string };

let funciones: Funcion[];
let owner: string;
let ventas: string;

const SOLO_SERVIDOR = [
  "crear_pedido_con_reserva", "cancelar_pedido_publico", "ejecutar_liberacion_reservas", "procesar_estado_pago",
  "registrar_conciliacion", "registrar_notificacion_mp", "actualizar_notificacion_mp",
];
const CON_SESION = [
  "es_owner_activo", "rol_panel_activo", "cambiar_situacion_origen", "revisar_documento_origen", "registrar_acceso_documento",
  "ajustar_stock", "cambiar_precio_venta", "cambiar_costo", "asignar_rol_usuario", "cambiar_estado_logistico",
  "guardar_nota_pedido", "confirmar_pedido_manual", "cancelar_pedido", "reactivar_pedido_tardio",
  "registrar_reembolso_tardio", "resolver_caso_pago",
];
const SOLO_OWNER = [
  ["cambiar_situacion_origen", "select public.cambiar_situacion_origen(gen_random_uuid(), 'pendiente', 'nota larga')"],
  ["revisar_documento_origen", "select public.revisar_documento_origen(gen_random_uuid(), 'aprobado', 'nota')"],
  ["registrar_acceso_documento", "select public.registrar_acceso_documento(gen_random_uuid())"],
  ["cambiar_precio_venta", "select public.cambiar_precio_venta(gen_random_uuid(), 100)"],
  ["cambiar_costo", "select public.cambiar_costo(gen_random_uuid(), 100)"],
  ["asignar_rol_usuario", "select public.asignar_rol_usuario(gen_random_uuid(), 'Nombre', 'ventas', true)"],
  ["reactivar_pedido_tardio", "select public.reactivar_pedido_tardio(gen_random_uuid())"],
  ["registrar_reembolso_tardio", "select public.registrar_reembolso_tardio(gen_random_uuid(), 'REF123')"],
  ["resolver_caso_pago", "select public.resolver_caso_pago(gen_random_uuid(), 'nota larga', null)"],
] as const;

beforeAll(async () => {
  owner = await crearUsuario("owner");
  ventas = await crearUsuario("ventas");
  funciones = await admin<Funcion>(`
    select n.nspname as esquema, p.proname as nombre, p.oid::int as oid, p.oid::regprocedure::text as firma,
           p.prosrc as cuerpo, pg_get_function_identity_arguments(p.oid) as argumentos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado') and p.prosecdef`);
});
afterAll(async () => { await pool.end(); await superPool.end(); });

describe("8.7.4 · funciones privilegiadas", () => {
  it("hay funciones privilegiadas para revisar", () => {
    expect(funciones.length).toBeGreaterThan(25);
  });

  it("1. ninguna función SECURITY DEFINER carece de search_path fijo", async () => {
    const sin = await admin<{ firma: string }>(`
      select p.oid::regprocedure::text as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c = 'search_path=""')`);
    expect(sin).toEqual([]);
  });

  it("2. ninguna tiene EXECUTE para PUBLIC ni anon, y solo las del catálogo para authenticated o service_role", async () => {
    const permisos = await admin<{ nombre: string; rol: string }>(`
      select p.proname as nombre, r.rolname as rol
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join pg_roles r
      where n.nspname in ('public', 'privado') and p.prosecdef
        and r.rolname in ('anon', 'authenticated', 'service_role')
        and has_function_privilege(r.oid, p.oid, 'EXECUTE')`);
    expect(permisos.filter((x) => x.rol === "anon")).toEqual([]);
    const auth = permisos.filter((x) => x.rol === "authenticated").map((x) => x.nombre).sort();
    expect(auth).toEqual([...CON_SESION].sort());
    // service_role es miembro de ninguna de estas; solo tiene las de servidor.
    const serv = permisos.filter((x) => x.rol === "service_role").map((x) => x.nombre).sort();
    expect(serv).toEqual([...SOLO_SERVIDOR].sort());
    const publicas = await admin<{ firma: string }>(`
      select p.oid::regprocedure::text as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosecdef
        and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE')`);
    expect(publicas).toEqual([]);
  });

  it("3. anon no llama a ninguna; quien no es owner no llama a las de owner; service_role sin sesión tampoco", async () => {
    for (const f of [...CON_SESION, ...SOLO_SERVIDOR]) {
      const firma = funciones.find((x) => x.nombre === f && x.esquema === "public")!.firma;
      const permiso = await q<{ ok: boolean }>("anon", null, "select has_function_privilege($1, 'EXECUTE') as ok", [firma]);
      expect(permiso[0].ok, f).toBe(false);
    }
    for (const [nombre, sql] of SOLO_OWNER) {
      expect(await falla(q("authenticated", ventas, sql)), nombre).toMatch(/zm:no_autorizado/);
      expect(await falla(q("service_role", null, sql)), nombre).toMatch(/permission denied/);
    }
    // Incluso si service_role tuviera EXECUTE, sin sesión la validación interna rechaza.
    expect(await falla(q("authenticated", null, "select public.cambiar_precio_venta(gen_random_uuid(), 100)"))).toMatch(/zm:sin_sesion/);
    // Un owner inactivo deja de estar autorizado.
    const inactivo = await crearUsuario("owner", false);
    const p = await crearProducto(owner);
    expect(await falla(q("authenticated", inactivo, "select public.cambiar_precio_venta($1, 100)", [p]))).toMatch(/zm:no_autorizado/);
  });

  it("4. ninguna función recibe al usuario que llama como parámetro", () => {
    // Se revisan las funciones expuestas (EXECUTE para authenticated o service_role).
    // Las internas de privado reciben el actor ya validado por la función que las llama.
    const expuestas = funciones.filter((f) => f.esquema === "public" && [...CON_SESION, ...SOLO_SERVIDOR].includes(f.nombre));
    expect(expuestas.length).toBe(CON_SESION.length + SOLO_SERVIDOR.length);
    const sospechosas = expuestas.filter((f) => /\b(p_)?(usuario|user|uid|actor|owner|creado_por|revisado_por)\w*\b/i.test(f.argumentos));
    // asignar_rol_usuario recibe p_perfil: el usuario destino de la asignación, nunca la identidad de quien llama.
    expect(sospechosas.map((f) => f.firma)).toEqual([]);
  });

  it("5. no hay SQL dinámico en los cuerpos de las funciones", () => {
    const dinamicas = funciones.filter((f) => /\bexecute\s+(format|'|\$|[a-z_]+\s*\|\|)/i.test(f.cuerpo) || /\bexecute\s+v_/i.test(f.cuerpo));
    expect(dinamicas.map((f) => f.firma)).toEqual([]);
  });

  it("6. cada función que cambia estado deja su registro en la misma transacción", async () => {
    const p = await crearProducto(owner);
    const antes = await admin<{ n: string }>("select count(*)::text as n from public.audit_log");
    await q("authenticated", owner, "select public.cambiar_precio_venta($1, 5000)", [p]);
    await q("authenticated", owner, "select public.cambiar_costo($1, 3000)", [p]);
    const despues = await admin<{ accion: string; datos: unknown }>(
      "select accion, datos from public.audit_log where id > (select max(id) - 2 from public.audit_log) order by id");
    expect(Number(antes[0].n)).toBeGreaterThan(0);
    expect(despues.map((d) => d.accion)).toEqual(["precio_cambiado", "costo_cambiado"]);
    expect(JSON.stringify(despues[1].datos)).not.toContain("3000");
    // Si la función falla, no queda nada a medias (todo o nada).
    const v = await q<{ id: string }>("authenticated", owner,
      "insert into public.product_variants (product_id, size_id) select $1, id from public.sizes where codigo = '41' returning id", [p]);
    const movAntes = await admin("select 1 from public.stock_movements where variant_id = $1", [v[0].id]);
    expect(await falla(q("authenticated", owner, "select public.ajustar_stock($1, -5, 'resta sin stock')", [v[0].id])))
      .toMatch(/zm:ajuste_deja_negativo/);
    expect(await admin("select 1 from public.stock_movements where variant_id = $1", [v[0].id])).toHaveLength(movAntes.length);
  });

  it("7. el propietario real de las funciones no omite RLS", async () => {
    const r = await admin<{ rolbypassrls: boolean; rolsuper: boolean; rolcanlogin: boolean }>(
      "select rolbypassrls, rolsuper, rolcanlogin from pg_roles where rolname = 'zm_privilegiado'");
    expect(r[0]).toEqual({ rolbypassrls: false, rolsuper: false, rolcanlogin: false });
    const duenos = await admin<{ dueno: string }>(`
      select distinct pg_get_userbyid(p.proowner) as dueno from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and p.prosecdef`);
    expect(duenos.map((d) => d.dueno)).toEqual(["zm_privilegiado"]);
    // Sin su política propia, el rol no vería filas: se comprueba que las políticas están limitadas a zm_privilegiado.
    const politicas = await admin<{ roles: string[] }>(
      "select roles::text[] as roles from pg_policies where schemaname = 'public' and policyname = 'zm_privilegiado_acceso'");
    expect(politicas.length).toBe(20);
    for (const p of politicas) expect(p.roles).toEqual(["zm_privilegiado"]);
  });

  it("8. las vistas públicas no devuelven filas ni columnas ocultas", async () => {
    const opciones = await admin<{ reloptions: string[] | null }>(
      "select reloptions from pg_class where relname = 'vista_catalogo'");
    expect(opciones[0].reloptions).toContain("security_invoker=true");
    const columnas = await admin<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'vista_catalogo'");
    const nombres = columnas.map((c) => c.column_name).join(",");
    expect(nombres).not.toMatch(/costo|margen|stock_reservado|documento/);
    // Un producto pendiente no aparece en la vista para anon (cubierto también en 7.6).
    const p = await crearProducto(owner);
    expect(await q("anon", null, "select id from public.vista_catalogo where id = $1", [p])).toHaveLength(0);
  });
});
