// Pagos con Mercado Pago: idempotencia, orden, pagos tardíos, reactivación atómica y conciliación
// (Parte 1, 5.7 y 9.4; criterio de aceptación de la etapa 4, con datos de prueba, sin pagos reales).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin, crearPedido, crearProductoPublicado, crearUsuario, falla, habilitarCompraWeb, pedido, pool, procesarPago,
  q, superPool, variante,
} from "./helpers";

let owner: string;
let ventas: string;
let n = 0;
const idPago = () => `9${Date.now()}${(n += 1)}`;
const t = (segundos: number) => new Date(Date.UTC(2026, 11, 21, 12, 0, segundos)).toISOString();

beforeAll(async () => {
  owner = await crearUsuario("owner");
  ventas = await crearUsuario("ventas");
  await habilitarCompraWeb(owner);
});
afterAll(async () => { await pool.end(); await superPool.end(); });

async function pedidoWeb(precio = 50000, stock = 2, cantidad = 1) {
  const { producto, variantes } = await crearProductoPublicado(owner, precio, { "40": stock });
  const r = await crearPedido("web", [{ variante_id: variantes["40"], cantidad }]);
  return { ...r, producto, v: variantes["40"], total: precio * cantidad };
}

async function pago(referenciaExterna: string) {
  const r = await admin<{ estado: string; es_tardio: boolean; resolucion_tardia: string; anomalia: string; id: string }>(
    "select * from public.payments where referencia_externa = $1", [referenciaExterna]);
  return r[0];
}

describe("pago aprobado a tiempo (9.4.5)", () => {
  it("confirma la reserva y el pedido pasa a pagado", async () => {
    const p = await pedidoWeb(50000, 2, 1);
    const id = idPago();
    expect((await procesarPago({ id, ref: p.codigo, estado: "pendiente", monto: p.total, fecha: t(1) })).resultado).toBe("aplicado");
    const r = await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(2) });
    expect(r.efecto).toBe("pedido_pagado");
    expect((await pedido(p.pedido_id)).estado).toBe("pagado");
    expect(await variante(p.v)).toEqual({ stock_disponible: 1, stock_reservado: 0 });
  });

  it("decide el estado registrado, no el reloj: reserva vencida pero todavía activa se confirma", async () => {
    const p = await pedidoWeb();
    await admin("update public.orders set expira_en = now() - interval '5 minutes' where id = $1", [p.pedido_id]);
    const r = await procesarPago({ id: idPago(), ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(3) });
    expect(r.efecto).toBe("pedido_pagado");
  });

  it("un pago rechazado deja el pedido pendiente y la reserva activa", async () => {
    const p = await pedidoWeb();
    const r = await procesarPago({ id: idPago(), ref: p.codigo, estado: "rechazado", monto: p.total, fecha: t(1) });
    expect(r.resultado).toBe("aplicado");
    expect((await pedido(p.pedido_id)).estado).toBe("pendiente_pago");
    expect(await variante(p.v)).toEqual({ stock_disponible: 1, stock_reservado: 1 });
    // Reintento del cliente con otro pago aprobado.
    expect((await procesarPago({ id: idPago(), ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(9) })).efecto).toBe("pedido_pagado");
  });
});

describe("idempotencia y orden (9.4.3 y 9.4.4)", () => {
  it("el mismo aviso repetido no duplica efectos", async () => {
    const p = await pedidoWeb(50000, 3, 1);
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(5) });
    const r2 = await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(5) });
    expect(r2.resultado).toBe("ya_aplicado");
    expect(await variante(p.v)).toEqual({ stock_disponible: 2, stock_reservado: 0 });
    const pagos = await admin("select 1 from public.payments where order_id = $1", [p.pedido_id]);
    expect(pagos).toHaveLength(1);
  });

  it("avisos simultáneos del mismo pago se serializan: un solo efecto", async () => {
    const p = await pedidoWeb(50000, 3, 1);
    const id = idPago();
    const r = await Promise.all(Array.from({ length: 8 }, () =>
      procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(7) })));
    expect(r.filter((x) => x.efecto === "pedido_pagado")).toHaveLength(1);
    expect(r.filter((x) => x.resultado === "ya_aplicado")).toHaveLength(7);
    expect(await variante(p.v)).toEqual({ stock_disponible: 2, stock_reservado: 0 });
  });

  it("un estado más viejo no pisa uno más nuevo (obsoleto)", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(20) });
    const r = await procesarPago({ id, ref: p.codigo, estado: "pendiente", monto: p.total, fecha: t(10) });
    expect(r.resultado).toBe("obsoleto");
    expect((await pago(id)).estado).toBe("aprobado");
  });

  it("una transición no permitida no se aplica y queda para revisión", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(20) });
    const r = await procesarPago({ id, ref: p.codigo, estado: "pendiente", monto: p.total, fecha: t(30) });
    expect(r.resultado).toBe("no_permitido");
    const pg = await pago(id);
    expect(pg.estado).toBe("aprobado");
    expect(pg.anomalia).toBe("estado_inconsistente");
    expect((await pedido(p.pedido_id)).estado).toBe("pagado");
  });

  it("un salto por avisos perdidos guarda el estado real, lo marca y no confirma el pedido", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "pendiente", monto: p.total, fecha: t(1) });
    const r = await procesarPago({ id, ref: p.codigo, estado: "reembolsado", monto: p.total, fecha: t(50), reembolsado: p.total });
    expect(r.anomalia).toBe("estado_inconsistente");
    expect((await pago(id)).estado).toBe("reembolsado");
    expect((await pedido(p.pedido_id)).estado).toBe("pendiente_pago");
  });

  it("misma fecha y estado distinto no se aplica", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "en_proceso", monto: p.total, fecha: t(5) });
    const r = await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(5) });
    expect(r.resultado).toBe("obsoleto");
    expect((await pago(id)).estado).toBe("en_proceso");
  });

  it("los eventos quedan registrados y son inmutables", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(5) });
    const ev = await admin<{ resultado: string }>("select resultado from public.payment_events where mp_payment_id = $1", [id]);
    expect(ev.map((e) => e.resultado)).toEqual(["aplicado"]);
    expect(await falla(admin("delete from public.payment_events where mp_payment_id = $1", [id]))).toMatch(/zm:registro_inmutable/);
  });
});

describe("anomalías (9.4.5)", () => {
  it("monto distinto, referencia desconocida, pago duplicado y pedido por WhatsApp", async () => {
    const p = await pedidoWeb();
    const a = await procesarPago({ id: idPago(), ref: p.codigo, estado: "aprobado", monto: p.total - 1, fecha: t(1) });
    expect(a.anomalia).toBe("monto_distinto");
    expect((await pedido(p.pedido_id)).estado).toBe("pendiente_pago");

    const b = await procesarPago({ id: idPago(), ref: "ZM-NOEXISTE00", estado: "aprobado", monto: 100, fecha: t(1) });
    expect(b.anomalia).toBe("referencia_desconocida");

    await procesarPago({ id: idPago(), ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(2) });
    const c = await procesarPago({ id: idPago(), ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(3) });
    expect(c.anomalia).toBe("pago_duplicado");

    const { variantes } = await crearProductoPublicado(owner, 1000, { "40": 1 });
    const w = await crearPedido("whatsapp", [{ variante_id: variantes["40"], cantidad: 1 }]);
    const d = await procesarPago({ id: idPago(), ref: w.codigo, estado: "aprobado", monto: 1000, fecha: t(1) });
    expect(d.anomalia).toBe("estado_inconsistente");
    expect((await pedido(w.pedido_id)).estado).toBe("pendiente_confirmacion");
  });

  it("un reembolso o contracargo sobre un pedido pagado solo se señala", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(1) });
    const r = await procesarPago({ id, ref: p.codigo, estado: "contracargo", monto: p.total, fecha: t(9) });
    expect(r.anomalia).toBe("estado_inconsistente");
    expect((await pedido(p.pedido_id)).estado).toBe("pagado");
    expect(await variante(p.v)).toEqual({ stock_disponible: 1, stock_reservado: 0 });
  });

  it("el owner resuelve un caso con nota; ventas no puede", async () => {
    const p = await pedidoWeb();
    const id = idPago();
    await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total + 5, fecha: t(1) });
    const pg = await pago(id);
    expect(await falla(q("authenticated", ventas, "select public.resolver_caso_pago($1, 'nota larga', null)", [pg.id])))
      .toMatch(/zm:no_autorizado/);
    await q("authenticated", owner, "select public.resolver_caso_pago($1, 'Devuelto a mano en MP', 'R12345')", [pg.id]);
    expect(await falla(q("authenticated", owner, "select public.resolver_caso_pago($1, 'otra vez', null)", [pg.id])))
      .toMatch(/zm:caso_ya_resuelto/);
  });
});

describe("pagos tardíos y reactivación atómica (5.7)", () => {
  async function pedidoTardio(stock = 1, cantidad = 1) {
    const p = await pedidoWeb(70000, stock, cantidad);
    await admin("update public.orders set expira_en = now() - interval '1 minute' where id = $1", [p.pedido_id]);
    await q("service_role", null, "select public.ejecutar_liberacion_reservas()");
    expect((await pedido(p.pedido_id)).estado).toBe("expirado");
    const id = idPago();
    const r = await procesarPago({ id, ref: p.codigo, estado: "aprobado", monto: p.total, fecha: t(40) });
    expect(r.efecto).toBe("pago_tardio");
    return { ...p, idPago: id };
  }

  it("un pago aprobado después de la liberación va a revisión sin tocar el stock", async () => {
    const p = await pedidoTardio(2, 1);
    expect((await pedido(p.pedido_id)).estado).toBe("requiere_revision");
    expect(await variante(p.v)).toEqual({ stock_disponible: 2, stock_reservado: 0 });
    const pg = await pago(p.idPago);
    expect([pg.es_tardio, pg.resolucion_tardia]).toEqual([true, "pendiente"]);
  });

  it("reactivar con stock: reserva y confirma en una transacción", async () => {
    const p = await pedidoTardio(2, 1);
    const r = await q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]);
    expect(r[0].r.resultado).toBe("reactivado");
    expect((await pedido(p.pedido_id)).estado).toBe("pagado");
    expect(await variante(p.v)).toEqual({ stock_disponible: 1, stock_reservado: 0 });
    expect((await pago(p.idPago)).resolucion_tardia).toBe("reactivado");
    const reservas = await admin<{ estado: string }>("select estado from public.reservas where order_id = $1 order by creado_en", [p.pedido_id]);
    expect(reservas.map((x) => x.estado)).toEqual(["liberada", "confirmada"]);
    // Un segundo intento no hace nada.
    const r2 = await q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]);
    expect(r2[0].r.resultado).toBe("ya_resuelto");
    expect(await variante(p.v)).toEqual({ stock_disponible: 1, stock_reservado: 0 });
  });

  it("reactivar sin stock: no cambia nada y queda auditado", async () => {
    const p = await pedidoTardio(1, 1);
    await q("authenticated", owner, "select public.ajustar_stock($1, -1, 'vendido en el local')", [p.v]);
    const r = await q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]);
    expect(r[0].r.resultado).toBe("sin_stock");
    expect((await pedido(p.pedido_id)).estado).toBe("requiere_revision");
    expect(await variante(p.v)).toEqual({ stock_disponible: 0, stock_reservado: 0 });
    const aud = await admin<{ datos: { resultado: string } }>(
      "select datos from public.audit_log where accion = 'reactivacion_intentada' and entidad_id = $1", [p.pedido_id]);
    expect(aud[0].datos.resultado).toBe("sin_stock");
    // Reembolso manual registrado: el pedido se cancela sin tocar el stock.
    expect(await falla(q("authenticated", owner, "select public.registrar_reembolso_tardio($1, '')", [p.pedido_id])))
      .toMatch(/zm:referencia_reembolso_obligatoria/);
    const rr = await q<{ r: { resultado: string } }>("authenticated", owner,
      "select public.registrar_reembolso_tardio($1, 'MP-REEMB-001') as r", [p.pedido_id]);
    expect(rr[0].r.resultado).toBe("reembolsado");
    expect((await pedido(p.pedido_id)).estado).toBe("cancelado");
    expect((await pago(p.idPago)).resolucion_tardia).toBe("reembolsado");
  });

  it("no reactiva un pago que Mercado Pago ya muestra reembolsado ni uno verificado hace mucho", async () => {
    const p = await pedidoTardio(2, 1);
    await procesarPago({ id: p.idPago, ref: p.codigo, estado: "reembolsado", monto: p.total, fecha: t(80), reembolsado: p.total });
    const r = await q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]);
    expect(r[0].r.resultado).toBe("pago_no_valido");

    const p2 = await pedidoTardio(2, 1);
    await admin("update public.payments set verificado_en = now() - interval '1 hour' where referencia_externa = $1", [p2.idPago]);
    const r2 = await q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p2.pedido_id]);
    expect(r2[0].r.resultado).toBe("pago_no_valido");
    expect((await pedido(p2.pedido_id)).estado).toBe("requiere_revision");
  });

  it("solo el owner reactiva", async () => {
    const p = await pedidoTardio(1, 1);
    expect(await falla(q("authenticated", ventas, "select public.reactivar_pedido_tardio($1)", [p.pedido_id]))).toMatch(/zm:no_autorizado/);
  });

  it("concurrencia: dos reactivaciones simultáneas producen un solo efecto", async () => {
    const p = await pedidoTardio(3, 1);
    const r = await Promise.all([
      q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]),
      q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]),
    ]);
    expect(r.map((x) => x[0].r.resultado).sort()).toEqual(["reactivado", "ya_resuelto"]);
    expect(await variante(p.v)).toEqual({ stock_disponible: 2, stock_reservado: 0 });
  });

  it("concurrencia: reactivar y registrar el reembolso a la vez resuelven una sola vez", async () => {
    const p = await pedidoTardio(3, 1);
    const r = await Promise.all([
      q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]),
      q<{ r: { resultado: string } }>("authenticated", owner, "select public.registrar_reembolso_tardio($1, 'MP-R-77') as r", [p.pedido_id]),
    ]);
    const resultados = r.map((x) => x[0].r.resultado);
    expect(resultados.filter((x) => x === "ya_resuelto")).toHaveLength(1);
    const estado = (await pedido(p.pedido_id)).estado;
    expect(["pagado", "cancelado"]).toContain(estado);
    expect(await variante(p.v)).toEqual(estado === "pagado"
      ? { stock_disponible: 2, stock_reservado: 0 } : { stock_disponible: 3, stock_reservado: 0 });
  });

  it("concurrencia: reactivación contra la compra de la última unidad, sin sobreventa", async () => {
    for (let i = 0; i < 5; i++) {
      const p = await pedidoTardio(1, 1);
      const [reac, compra] = await Promise.allSettled([
        q<{ r: { resultado: string } }>("authenticated", owner, "select public.reactivar_pedido_tardio($1) as r", [p.pedido_id]),
        crearPedido("web", [{ variante_id: p.v, cantidad: 1 }]),
      ]);
      const reactivo = reac.status === "fulfilled" && reac.value[0].r.resultado === "reactivado";
      const compro = compra.status === "fulfilled";
      expect(reactivo !== compro).toBe(true); // exactamente uno de los dos obtiene la unidad
      const v = await variante(p.v);
      expect(v.stock_disponible).toBe(0);
      expect(v.stock_disponible + v.stock_reservado).toBe(compro ? 1 : 0);
    }
  });
});

describe("conciliación y bandeja de avisos (9.4.1 y 9.4.7)", () => {
  it("registra la ejecución y las diferencias", async () => {
    const r = await q<{ id: string }>("service_role", null,
      `select public.registrar_conciliacion('completa', now() - interval '1 minute', now() - interval '3 days', now(), 12,
        $1::jsonb, 'con_diferencias') as id`,
      [JSON.stringify([{ tipo: "reembolso_no_confirmado", mp_payment_id: "123456", detalle: "x" }])]);
    expect(r[0].id).toBeTruthy();
    const ev = await admin<{ resultado: string; detalle: string }>(
      "select resultado, detalle from public.payment_events where mp_payment_id = '123456' and origen = 'conciliacion'");
    expect(ev[0]).toEqual({ resultado: "anomalia", detalle: "reembolso_no_confirmado" });
    expect(await falla(q("authenticated", owner, "select public.registrar_conciliacion('completa', now(), null, null, 0, '[]', 'ok')")))
      .toMatch(/permission denied/);
  });

  it("los avisos con firma inválida quedan descartados", async () => {
    const r = await q<{ id: string }>("service_role", null, "select public.registrar_notificacion_mp('1', 'payment', 'req', false) as id");
    const fila = await admin<{ estado_proceso: string }>("select estado_proceso from public.mp_notificaciones where id = $1", [r[0].id]);
    expect(fila[0].estado_proceso).toBe("descartada");
    const ok = await q<{ id: string }>("service_role", null, "select public.registrar_notificacion_mp('2', 'payment', 'req', true) as id");
    await q("service_role", null, "select public.actualizar_notificacion_mp($1, 'error', 'timeout')", [ok[0].id]);
    const f2 = await admin<{ estado_proceso: string; intentos: number }>(
      "select estado_proceso, intentos from public.mp_notificaciones where id = $1", [ok[0].id]);
    expect(f2[0]).toEqual({ estado_proceso: "error", intentos: 1 });
  });

  it("anon y authenticated no ven pagos; ventas tampoco", async () => {
    for (const [rol, u] of [["anon", null], ["authenticated", ventas]] as const) {
      const r = await q(rol, u, "select id from public.payments").catch((e: Error) => e.message);
      if (typeof r === "string") expect(r).toMatch(/permission denied/);
      else expect(r).toHaveLength(0);
    }
  });
});
