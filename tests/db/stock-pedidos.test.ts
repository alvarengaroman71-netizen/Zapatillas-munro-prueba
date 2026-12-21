// Stock, reservas y pedidos (Parte 1, sección 5; 9.1; 9.2). Incluye pruebas de concurrencia (etapa 3).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin, clave, cliente, crearPedido, crearProductoPublicado, crearUsuario, falla, habilitarCompraWeb, pedido,
  pool, q, superPool, variante,
} from "./helpers";

let owner: string;
let ventas: string;
let stockU: string;

beforeAll(async () => {
  owner = await crearUsuario("owner");
  ventas = await crearUsuario("ventas");
  stockU = await crearUsuario("stock");
  await habilitarCompraWeb(owner);
});
afterAll(async () => { await pool.end(); await superPool.end(); });

describe("ajustes manuales (5.2)", () => {
  it("suman y restan disponible con motivo, nunca dejan negativo y quedan en el historial", async () => {
    const { variantes } = await crearProductoPublicado(owner, 5000, { "40": 3 });
    const v = variantes["40"];
    await q("authenticated", stockU, "select public.ajustar_stock($1, 2, 'llegó mercadería')", [v]);
    expect(await variante(v)).toEqual({ stock_disponible: 5, stock_reservado: 0 });
    expect(await falla(q("authenticated", owner, "select public.ajustar_stock($1, -6, 'rotura')", [v]))).toMatch(/zm:ajuste_deja_negativo/);
    expect(await falla(q("authenticated", owner, "select public.ajustar_stock($1, -1, '')", [v]))).toMatch(/zm:motivo_obligatorio/);
    expect(await falla(q("authenticated", ventas, "select public.ajustar_stock($1, 1, 'motivo')", [v]))).toMatch(/zm:no_autorizado/);
    const movs = await admin<{ tipo: string; delta_disponible: number }>(
      "select tipo, delta_disponible from public.stock_movements where variant_id = $1 order by creado_en", [v]);
    expect(movs).toEqual([{ tipo: "ajuste", delta_disponible: 3 }, { tipo: "ajuste", delta_disponible: 2 }]);
  });

  it("el navegador no escribe stock directamente", async () => {
    const { variantes } = await crearProductoPublicado(owner);
    expect(await falla(q("authenticated", owner, "update public.product_variants set stock_disponible = 99 where id = $1", [variantes["40"]])))
      .toMatch(/permission denied/);
    expect(await falla(q("service_role", null, "update public.product_variants set stock_disponible = 99 where id = $1", [variantes["40"]])))
      .toMatch(/permission denied/);
  });
});

describe("compra web y reservas (5.3 a 5.5, 9.1)", () => {
  it("reserva por 30 minutos con precios de la base y crea el pedido pendiente_pago", async () => {
    const { variantes } = await crearProductoPublicado(owner, 12345600, { "40": 2, "41": 1 });
    const r = await crearPedido("web", [{ variante_id: variantes["40"], cantidad: 2 }, { variante_id: variantes["41"], cantidad: 1 }]);
    expect(r.estado).toBe("pendiente_pago");
    expect(Number(r.total_centavos)).toBe(12345600 * 3);
    expect(r.codigo).toMatch(/^ZM-[A-Z2-9]{10}$/);
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 0, stock_reservado: 2 });
    const reservas = await admin<{ minutos: number }>(
      "select round(extract(epoch from (expira_en - creado_en)) / 60)::int as minutos from public.reservas where order_id = $1", [r.pedido_id]);
    expect(reservas.every((x) => x.minutos === 30)).toBe(true);
  });

  it("la misma clave de idempotencia devuelve el mismo pedido", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "40": 5 });
    const k = clave();
    const a = await crearPedido("web", [{ variante_id: variantes["40"], cantidad: 1 }], k);
    const b = await crearPedido("web", [{ variante_id: variantes["40"], cantidad: 1 }], k);
    expect(b.pedido_id).toBe(a.pedido_id);
    expect(b.repetido).toBe(true);
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 4, stock_reservado: 1 });
  });

  it("sin stock para todos los ítems no crea nada y avisa qué talle falta", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "40": 1, "41": 5 });
    const err = await falla(crearPedido("web", [{ variante_id: variantes["40"], cantidad: 2 }, { variante_id: variantes["41"], cantidad: 1 }]));
    expect(err).toMatch(/zm:sin_stock/);
    expect(await variante(variantes["41"])).toEqual({ stock_disponible: 5, stock_reservado: 0 });
  });

  it("valida los datos del cliente y los ítems", async () => {
    const { variantes } = await crearProductoPublicado(owner);
    const items = JSON.stringify([{ variante_id: variantes["40"], cantidad: 1 }]);
    const llamar = (canal: string, it: string, cli: object, k = clave()) =>
      q("service_role", null, "select public.crear_pedido_con_reserva($1, $2, $3, $4)", [canal, it, JSON.stringify(cli), k]);
    expect(await falla(llamar("web", items, { ...cliente, email: "no-es-email" }))).toMatch(/zm:email_invalido/);
    expect(await falla(llamar("web", items, { ...cliente, telefono: "abc" }))).toMatch(/zm:telefono_invalido/);
    expect(await falla(llamar("web", JSON.stringify([{ variante_id: variantes["40"], cantidad: 0 }]), cliente))).toMatch(/zm:items_invalidos/);
    expect(await falla(llamar("web", JSON.stringify([{ variante_id: "no-uuid", cantidad: 1 }]), cliente))).toMatch(/zm:items_invalidos/);
    expect(await falla(llamar("web", items, cliente, "corta"))).toMatch(/zm:clave_idempotencia_invalida/);
    // anon no puede crear pedidos directamente: solo el servidor.
    expect(await falla(q("anon", null, "select public.crear_pedido_con_reserva('web', $1, $2, $3)", [items, JSON.stringify(cliente), clave()])))
      .toMatch(/permission denied/);
  });

  it("concurrencia: diez clientes compran la última unidad y solo uno la obtiene", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "42": 1 });
    const intentos = await Promise.allSettled(
      Array.from({ length: 10 }, () => crearPedido("web", [{ variante_id: variantes["42"], cantidad: 1 }])),
    );
    const ok = intentos.filter((i) => i.status === "fulfilled");
    const sinStock = intentos.filter((i) => i.status === "rejected" && /zm:sin_stock/.test(String(i.reason)));
    expect(ok).toHaveLength(1);
    expect(sinStock).toHaveLength(9);
    expect(await variante(variantes["42"])).toEqual({ stock_disponible: 0, stock_reservado: 1 });
  });

  it("concurrencia: el mismo intento enviado en paralelo crea un solo pedido", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "42": 5 });
    const k = clave();
    const r = await Promise.all(Array.from({ length: 6 }, () => crearPedido("web", [{ variante_id: variantes["42"], cantidad: 1 }], k)));
    expect(new Set(r.map((x) => x.pedido_id)).size).toBe(1);
    expect(await variante(variantes["42"])).toEqual({ stock_disponible: 4, stock_reservado: 1 });
    const reservas = await admin("select 1 from public.reservas where order_id = $1", [r[0].pedido_id]);
    expect(reservas).toHaveLength(1);
  });

  it("concurrencia: pedidos cruzados sobre dos talles no se bloquean entre sí", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "38": 20, "39": 20 });
    const a = [{ variante_id: variantes["38"], cantidad: 1 }, { variante_id: variantes["39"], cantidad: 1 }];
    const b = [{ variante_id: variantes["39"], cantidad: 1 }, { variante_id: variantes["38"], cantidad: 1 }];
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => crearPedido("web", i % 2 ? a : b)));
    expect(r).toHaveLength(10);
    expect(await variante(variantes["38"])).toEqual({ stock_disponible: 10, stock_reservado: 10 });
  });

  it("vencida la reserva, el job expira el pedido y devuelve el stock", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "40": 2 });
    const r = await crearPedido("web", [{ variante_id: variantes["40"], cantidad: 2 }]);
    await admin("update public.orders set expira_en = now() - interval '1 minute' where id = $1", [r.pedido_id]);
    const liberados = await q<{ n: number }>("service_role", null, "select public.ejecutar_liberacion_reservas() as n");
    expect(liberados[0].n).toBeGreaterThanOrEqual(1);
    expect((await pedido(r.pedido_id)).estado).toBe("expirado");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 2, stock_reservado: 0 });
    const res = await admin<{ estado: string }>("select estado from public.reservas where order_id = $1", [r.pedido_id]);
    expect(res.map((x) => x.estado)).toEqual(["liberada"]);
    // Volver a correr el job no hace nada más.
    await q("service_role", null, "select public.ejecutar_liberacion_reservas()");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 2, stock_reservado: 0 });
  });

  it("el cliente puede cancelar su pedido pendiente y el stock vuelve", async () => {
    const { variantes } = await crearProductoPublicado(owner, 1000, { "40": 1 });
    const r = await crearPedido("web", [{ variante_id: variantes["40"], cantidad: 1 }]);
    const c = await q<{ e: string }>("service_role", null, "select public.cancelar_pedido_publico($1) as e", [r.codigo]);
    expect(c[0].e).toBe("cancelado");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 1, stock_reservado: 0 });
    // Dos veces no libera dos veces.
    const c2 = await q<{ e: string }>("service_role", null, "select public.cancelar_pedido_publico($1) as e", [r.codigo]);
    expect(c2[0].e).toBe("cancelado");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 1, stock_reservado: 0 });
  });

  it("con la compra web deshabilitada no se crean pedidos web", async () => {
    const { variantes } = await crearProductoPublicado(owner);
    await q("authenticated", owner, "update public.configuracion set compra_web_habilitada = false where id = 1");
    try {
      expect(await falla(crearPedido("web", [{ variante_id: variantes["40"], cantidad: 1 }]))).toMatch(/zm:compra_web_deshabilitada/);
      // WhatsApp sigue funcionando.
      expect((await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }])).estado).toBe("pendiente_confirmacion");
    } finally {
      await habilitarCompraWeb(owner);
    }
  });
});

describe("pedido por WhatsApp (9.2)", () => {
  it("reserva 24 horas; al confirmar baja el reservado y pasa a a_coordinar", async () => {
    const { variantes } = await crearProductoPublicado(owner, 2000, { "40": 3 });
    const r = await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 2 }]);
    expect(r.estado).toBe("pendiente_confirmacion");
    const horas = await admin<{ h: number }>(
      "select round(extract(epoch from (expira_en - creado_en)) / 3600)::int as h from public.orders where id = $1", [r.pedido_id]);
    expect(horas[0].h).toBe(24);
    await q("authenticated", ventas, "select public.confirmar_pedido_manual($1)", [r.pedido_id]);
    expect((await pedido(r.pedido_id)).estado).toBe("a_coordinar");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 1, stock_reservado: 0 });
    expect(await falla(q("authenticated", ventas, "select public.confirmar_pedido_manual($1)", [r.pedido_id])))
      .toMatch(/zm:pedido_no_confirmable/);
    // Estados logísticos.
    await q("authenticated", ventas, "select public.cambiar_estado_logistico($1, 'preparando')", [r.pedido_id]);
    await q("authenticated", ventas, "select public.cambiar_estado_logistico($1, 'enviado')", [r.pedido_id]);
    expect(await falla(q("authenticated", ventas, "select public.cambiar_estado_logistico($1, 'preparando')", [r.pedido_id])))
      .toMatch(/zm:transicion_no_permitida/);
    await q("authenticated", ventas, "select public.cambiar_estado_logistico($1, 'entregado')", [r.pedido_id]);
    expect(await falla(q("authenticated", stockU, "select public.guardar_nota_pedido($1, 'nota')", [r.pedido_id])))
      .toMatch(/zm:no_autorizado/);
  });

  it("cancelar libera la reserva; una reserva vencida ya no se puede confirmar", async () => {
    const { variantes } = await crearProductoPublicado(owner, 2000, { "40": 2 });
    const a = await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    await q("authenticated", owner, "select public.cancelar_pedido($1, 'cliente no respondió')", [a.pedido_id]);
    expect((await pedido(a.pedido_id)).estado).toBe("cancelado");
    expect(await variante(variantes["40"])).toEqual({ stock_disponible: 2, stock_reservado: 0 });
    const b = await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    await admin("update public.orders set expira_en = now() - interval '1 hour' where id = $1", [b.pedido_id]);
    await q("service_role", null, "select public.ejecutar_liberacion_reservas()");
    expect(await falla(q("authenticated", owner, "select public.confirmar_pedido_manual($1)", [b.pedido_id])))
      .toMatch(/zm:pedido_no_confirmable/);
  });

  it("concurrencia: confirmar y cancelar a la vez deja un único resultado coherente", async () => {
    const { variantes } = await crearProductoPublicado(owner, 2000, { "40": 1 });
    const r = await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    const res = await Promise.allSettled([
      q("authenticated", owner, "select public.confirmar_pedido_manual($1)", [r.pedido_id]),
      q("authenticated", ventas, "select public.cancelar_pedido($1, 'duplicado')", [r.pedido_id]),
    ]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const estado = (await pedido(r.pedido_id)).estado;
    const v = await variante(variantes["40"]);
    if (estado === "a_coordinar") expect(v).toEqual({ stock_disponible: 0, stock_reservado: 0 });
    else expect(v).toEqual({ stock_disponible: 1, stock_reservado: 0 });
  });
});

describe("borrado de productos (6.3)", () => {
  it("un producto con pedidos no se borra: se archiva", async () => {
    const { producto, variantes } = await crearProductoPublicado(owner);
    await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    expect(await falla(q("authenticated", owner, "delete from public.products where id = $1", [producto])))
      .toMatch(/zm:producto_con_pedidos_archivar/);
    await q("authenticated", owner, "update public.products set activo = false, archivado = true where id = $1", [producto]);
  });
});
