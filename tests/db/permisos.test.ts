// Permisos por rol (Parte 1, 8.1 y 8.2) y privacidad de costos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, crearPedido, crearProducto, crearProductoPublicado, crearUsuario, falla, habilitarCompraWeb, pool, q, superPool } from "./helpers";

let owner: string;
let ventas: string;
let stockU: string;
let sinRol: string;

beforeAll(async () => {
  owner = await crearUsuario("owner");
  ventas = await crearUsuario("ventas");
  stockU = await crearUsuario("stock");
  sinRol = await crearUsuario(null);
  await habilitarCompraWeb(owner);
});
afterAll(async () => { await pool.end(); await superPool.end(); });

describe("costos y margen: solo owner", () => {
  it("nadie más que el owner ve product_costs", async () => {
    const { producto } = await crearProductoPublicado(owner);
    await q("authenticated", owner, "select public.cambiar_costo($1, 4000000)", [producto]);
    expect(await q("authenticated", owner, "select costo_centavos from public.product_costs where product_id = $1", [producto])).toHaveLength(1);
    for (const u of [ventas, stockU, sinRol]) {
      expect(await q("authenticated", u, "select costo_centavos from public.product_costs where product_id = $1", [producto])).toHaveLength(0);
      expect(await falla(q("authenticated", u, "select public.cambiar_costo($1, 1)", [producto]))).toMatch(/zm:no_autorizado/);
    }
    expect(await falla(q("anon", null, "select * from public.product_costs"))).toMatch(/permission denied/);
    // Los ítems de pedido nunca incluyen costo.
    const cols = await admin<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'order_items'");
    expect(cols.map((c) => c.column_name).join()).not.toMatch(/costo|margen/);
  });
});

describe("tabla 8.2", () => {
  it("ventas lee productos y pedidos pero no edita productos ni precios", async () => {
    const { producto, variantes } = await crearProductoPublicado(owner);
    await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    expect((await q("authenticated", ventas, "select id from public.orders")).length).toBeGreaterThan(0);
    expect(await q("authenticated", ventas, "update public.products set nombre = 'x' where id = $1 returning id", [producto])).toHaveLength(0);
    expect(await falla(q("authenticated", ventas, "select public.cambiar_precio_venta($1, 10)", [producto]))).toMatch(/zm:no_autorizado/);
  });

  it("stock gestiona imágenes y talles, no precios ni costos", async () => {
    const { producto, variantes } = await crearProductoPublicado(owner);
    await q("authenticated", stockU,
      "insert into public.product_images (product_id, storage_path, alt_text) values ($1, $2, 'frente')", [producto, `${producto}/a.jpg`]);
    await q("authenticated", stockU, "update public.product_variants set activo = false where id = $1", [variantes["40"]]);
    expect(await falla(q("authenticated", stockU, "select public.cambiar_precio_venta($1, 10)", [producto]))).toMatch(/zm:no_autorizado/);
    expect(await q("authenticated", stockU, "select id from public.payments")).toHaveLength(0);
  });

  it("un usuario sin perfil o inactivo no ve nada del panel", async () => {
    const p = await crearProducto(owner);
    expect(await q("authenticated", sinRol, "select id from public.products where id = $1", [p])).toHaveLength(0);
    expect(await q("authenticated", sinRol, "select id from public.orders")).toHaveLength(0);
    const inactivo = await crearUsuario("ventas", false);
    expect(await q("authenticated", inactivo, "select id from public.orders")).toHaveLength(0);
  });

  it("solo el owner asigna roles y no puede quitarse el rol a sí mismo", async () => {
    const nuevo = await crearUsuario(null);
    expect(await falla(q("authenticated", ventas, "select public.asignar_rol_usuario($1, 'Ana', 'ventas', true)", [nuevo]))).toMatch(/zm:no_autorizado/);
    await q("authenticated", owner, "select public.asignar_rol_usuario($1, 'Ana', 'ventas', true)", [nuevo]);
    expect((await q<{ rol: string }>("authenticated", nuevo, "select public.rol_panel_activo() as rol"))[0].rol).toBe("ventas");
    expect(await falla(q("authenticated", owner, "select public.asignar_rol_usuario($1, 'Yo', 'ventas', true)", [owner])))
      .toMatch(/zm:no_podes_quitarte_owner/);
    expect(await falla(q("authenticated", owner, "select public.asignar_rol_usuario(gen_random_uuid(), 'Nadie', 'ventas', true)")))
      .toMatch(/zm:usuario_inexistente/);
    // Nadie escribe profiles directamente.
    expect(await falla(q("authenticated", ventas, "update public.profiles set rol = 'owner' where id = $1", [ventas]))).toMatch(/permission denied/);
  });

  it("el primer owner se crea una sola vez", async () => {
    const r = await admin<{ n: number }>("select count(*)::int as n from public.profiles where rol = 'owner'");
    expect(r[0].n).toBeGreaterThan(0);
    expect(await falla(admin("select privado.crear_owner_inicial('x@y.z', 'Otro')"))).toMatch(/zm:ya_existe_owner/);
    expect(await falla(q("authenticated", owner, "select privado.crear_owner_inicial('x@y.z', 'Otro')"))).toMatch(/permission denied/);
  });

  it("solo owner edita la configuración; todos la leen", async () => {
    expect((await q("anon", null, "select nombre_tienda from public.configuracion")).length).toBe(1);
    expect(await q("authenticated", ventas, "update public.configuracion set whatsapp_numero = '5491100000000' returning id")).toHaveLength(0);
    expect(await falla(q("anon", null, "update public.configuracion set whatsapp_numero = '1'"))).toMatch(/permission denied/);
  });
});
