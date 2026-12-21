import { Pool, type PoolClient } from "pg";
import { randomUUID } from "node:crypto";

export const pool = new Pool({
  host: process.env.PGHOST ?? "/tmp",
  port: Number(process.env.PGPORT ?? 54329),
  user: "supa_admin",
  database: process.env.ZM_TEST_DB ?? "zm_vitest",
  max: 20,
});

/** Superusuario de la base local: solo para preparar datos que en Supabase maneja el propio servicio (auth.users). */
export const superPool = new Pool({
  host: process.env.PGHOST ?? "/tmp",
  port: Number(process.env.PGPORT ?? 54329),
  user: "postgres",
  database: process.env.ZM_TEST_DB ?? "zm_vitest",
  max: 2,
});

export type Rol = "anon" | "authenticated" | "service_role";

/** Ejecuta fn dentro de una transacción como un rol de la API de Supabase, con el JWT indicado. */
export async function como<T>(rol: Rol, usuario: string | null, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${rol}`);
    const claims = JSON.stringify(usuario ? { sub: usuario, role: rol } : { role: rol });
    await c.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Consulta como administrador de la base (supa_admin, imita al "postgres" de Supabase). */
export async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(sql, params);
  return r.rows as T[];
}

/** Atajo: una consulta como rol, devuelve filas. */
export async function q<T = Record<string, unknown>>(rol: Rol, usuario: string | null, sql: string, params: unknown[] = []) {
  return como(rol, usuario, async (c) => (await c.query(sql, params)).rows as T[]);
}

/** Espera que la promesa falle y devuelve el mensaje. */
export async function falla(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("Se esperaba un error y la operación funcionó");
}

export async function crearUsuario(rol: "owner" | "ventas" | "stock" | null, activo = true): Promise<string> {
  const id = randomUUID();
  await superPool.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@prueba.test`]);
  if (rol) await admin("insert into public.profiles (id, nombre, rol, activo) values ($1, $2, $3, $4)", [id, `Usuario ${rol}`, rol, activo]);
  return id;
}

let contador = 0;
export function unico(prefijo = "p") {
  contador += 1;
  return `${prefijo}-${Date.now().toString(36)}-${contador}`;
}

export async function categoriaId(): Promise<string> {
  const r = await admin<{ id: string }>("select id from public.categories order by orden limit 1");
  return r[0].id;
}

export async function talleId(codigo: string): Promise<string> {
  const r = await admin<{ id: string }>("select id from public.sizes where codigo = $1 and sistema = 'AR'", [codigo]);
  return r[0].id;
}

/** Crea un producto pendiente como owner. Devuelve su id. */
export async function crearProducto(owner: string, opciones: { marca?: boolean } = {}): Promise<string> {
  const slug = unico("zapa");
  let brandId: string | null = null;
  if (opciones.marca) {
    const b = await q<{ id: string }>("authenticated", owner,
      "insert into public.brands (nombre, slug) values ($1, $2) returning id", ["Marca " + slug, "marca-" + slug]);
    brandId = b[0].id;
  }
  const r = await q<{ id: string }>("authenticated", owner,
    `insert into public.products (category_id, brand_id, nombre, slug, descripcion)
     values ($1, $2, $3, $4, 'Zapatilla de prueba') returning id`,
    [await categoriaId(), brandId, "Zapatilla " + slug, slug]);
  return r[0].id;
}

/** Sube un documento (fila) como owner. */
export async function subirDocumento(owner: string, producto: string, tipo: string): Promise<string> {
  const r = await q<{ id: string }>("authenticated", owner,
    `insert into public.product_documents (product_id, tipo, nombre_original, mime_type, tamano_bytes, hash_sha256, storage_path_privado)
     values ($1, $2, 'doc.pdf', 'application/pdf', 1234, $3, $4) returning id`,
    [producto, tipo, "a".repeat(64), `${producto}/${randomUUID()}.pdf`]);
  return r[0].id;
}

/** Deja un producto publicado como genérico legítimo, con precio y stock en los talles indicados. */
export async function crearProductoPublicado(
  owner: string, precioCentavos = 10000000, stock: Record<string, number> = { "40": 5 },
): Promise<{ producto: string; variantes: Record<string, string> }> {
  const producto = await crearProducto(owner);
  const doc = await subirDocumento(owner, producto, "declaracion_origen");
  await q("authenticated", owner, "select public.revisar_documento_origen($1, 'aprobado', 'Revisado OK')", [doc]);
  await q("authenticated", owner, "select public.cambiar_situacion_origen($1, 'generico_legitimo', 'Origen verificado')", [producto]);
  await q("authenticated", owner, "select public.cambiar_precio_venta($1, $2)", [producto, precioCentavos]);
  const variantes: Record<string, string> = {};
  for (const [talle, cantidad] of Object.entries(stock)) {
    const v = await q<{ id: string }>("authenticated", owner,
      "insert into public.product_variants (product_id, size_id) values ($1, $2) returning id", [producto, await talleId(talle)]);
    variantes[talle] = v[0].id;
    if (cantidad > 0) await q("authenticated", owner, "select public.ajustar_stock($1, $2, 'stock inicial')", [v[0].id, cantidad]);
  }
  await q("authenticated", owner, "update public.products set activo = true where id = $1", [producto]);
  return { producto, variantes };
}

export async function habilitarCompraWeb(owner: string) {
  await q("authenticated", owner, "update public.configuracion set compra_web_habilitada = true where id = 1");
}

export function clave() {
  return randomUUID().replace(/-/g, "");
}

export const cliente = { nombre: "Cliente Prueba", telefono: "+54 11 5555-5555", email: "cliente@prueba.test" };

export async function crearPedido(canal: "web" | "whatsapp", items: { variante_id: string; cantidad: number }[], claveIdem = clave()) {
  const r = await q<{ r: { pedido_id: string; codigo: string; total_centavos: number; estado: string; repetido: boolean } }>(
    "service_role", null, "select public.crear_pedido_con_reserva($1, $2, $3, $4) as r",
    [canal, JSON.stringify(items), JSON.stringify(cliente), claveIdem]);
  return r[0].r;
}

export async function variante(id: string) {
  const r = await admin<{ stock_disponible: number; stock_reservado: number }>(
    "select stock_disponible, stock_reservado from public.product_variants where id = $1", [id]);
  return r[0];
}

export async function pedido(id: string) {
  const r = await admin<{ estado: string; total_centavos: string; codigo_publico: string }>("select * from public.orders where id = $1", [id]);
  return r[0];
}

/** Llama a procesar_estado_pago como el servidor. */
export async function procesarPago(p: {
  id: string; ref: string | null; estado: string; monto: number; fecha: string;
  moneda?: string; reembolsado?: number; origen?: string;
}) {
  const r = await q<{ r: { pago_id: string; resultado: string; efecto: string; anomalia: string } }>(
    "service_role", null,
    "select public.procesar_estado_pago($1, $2, $3, $4, $5, $6, $7, $8, $9) as r",
    [p.id, p.ref, p.estado, "detalle", p.monto, p.moneda ?? "ARS", p.reembolsado ?? 0, p.fecha, p.origen ?? "webhook"]);
  return r[0].r;
}
