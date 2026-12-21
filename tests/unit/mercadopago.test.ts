import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { firmaValida } from "@/lib/mercadopago/firma";
import { procesarPagoMp, type Rpc } from "@/lib/mercadopago/procesar";
import { ejecutarConciliacion, type DatosConciliacion } from "@/lib/mercadopago/conciliacion";
import { convertirPago, conReintentos, type Pasarela, type PagoMp } from "@/lib/mercadopago/pasarela";

const secreto = "secreto-de-prueba";
function firmar(dataId: string, requestId: string, ts = String(Math.floor(Date.now() / 1000))) {
  const manifiesto = `id:${dataId};request-id:${requestId};ts:${ts};`;
  return `ts=${ts},v1=${createHmac("sha256", secreto).update(manifiesto).digest("hex")}`;
}

describe("firma del aviso (9.4.1)", () => {
  it("acepta una firma correcta y rechaza la ausente, alterada o de otro pago", () => {
    const f = firmar("12345", "req-1");
    expect(firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "12345", secreto })).toBe(true);
    expect(firmaValida({ xSignature: null, xRequestId: "req-1", dataId: "12345", secreto })).toBe(false);
    expect(firmaValida({ xSignature: f.slice(0, -1) + (f.endsWith("0") ? "1" : "0"), xRequestId: "req-1", dataId: "12345", secreto })).toBe(false);
    expect(firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "99999", secreto })).toBe(false);
    expect(firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "12345", secreto: "otro" })).toBe(false);
    expect(firmaValida({ xSignature: "basura", xRequestId: "req-1", dataId: "12345", secreto })).toBe(false);
  });
});

const pagoMp = (p: Partial<PagoMp> = {}): PagoMp => ({
  id: "111", estado: "aprobado", estadoMp: "approved", detalle: "accredited", montoCentavos: 5000000, moneda: "ARS",
  reembolsadoCentavos: 0, fechaActualizacion: "2026-12-21T12:00:00.000Z", referenciaPedido: "ZM-ABCDEFGH23", ...p,
});
const pasarelaFalsa = (pagos: PagoMp[], extra: Partial<Pasarela> = {}): Pasarela => ({
  obtenerPago: vi.fn(async (id: string) => { const p = pagos.find((x) => x.id === id); if (!p) throw Object.assign(new Error("no"), { status: 404 }); return p; }),
  buscarPorReferencia: vi.fn(async (r: string) => pagos.filter((p) => p.referenciaPedido === r)),
  buscarPorRango: vi.fn(async () => pagos),
  crearPreferencia: vi.fn(),
  ...extra,
});

describe("procesar un pago", () => {
  it("usa el estado de la API, nunca el del aviso, y llama a procesar_estado_pago", async () => {
    const rpc = vi.fn<Rpc>(async () => ({ data: { resultado: "aplicado", efecto: "pedido_pagado", anomalia: "ninguna" }, error: null }));
    const r = await procesarPagoMp("111", "webhook", pasarelaFalsa([pagoMp()]), rpc);
    expect(r.ok && r.efecto).toBe("pedido_pagado");
    expect(rpc).toHaveBeenCalledWith("procesar_estado_pago", expect.objectContaining({
      p_mp_payment_id: "111", p_estado: "aprobado", p_monto_centavos: 5000000, p_referencia_pedido: "ZM-ABCDEFGH23", p_origen: "webhook",
    }));
  });
  it("un estado no mapeado no se aplica", async () => {
    const rpc = vi.fn<Rpc>();
    const r = await procesarPagoMp("111", "webhook", pasarelaFalsa([pagoMp({ estado: null, estadoMp: "in_mediation" })]), rpc);
    expect(r.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rechaza identificadores raros y propaga errores de la base", async () => {
    await expect(procesarPagoMp("1; drop", "webhook", pasarelaFalsa([]), vi.fn())).rejects.toThrow();
    const rpc = vi.fn<Rpc>(async () => ({ data: null, error: { message: "zm:datos_pago_incompletos" } }));
    await expect(procesarPagoMp("111", "webhook", pasarelaFalsa([pagoMp()]), rpc)).rejects.toThrow(/datos_pago/);
  });
  it("convierte la respuesta de la API a centavos", () => {
    const p = convertirPago({ id: 9, status: "refunded", transaction_amount: 1234.5, transaction_amount_refunded: 1234.5, currency_id: "ARS", date_last_updated: "2026-12-21T10:00:00.000-04:00", external_reference: "ZM-X" });
    expect(p).toMatchObject({ id: "9", estado: "reembolsado", montoCentavos: 123450, reembolsadoCentavos: 123450, fechaActualizacion: "2026-12-21T14:00:00.000Z" });
    expect(() => convertirPago({ id: 1 })).toThrow();
  });
  it("reintenta con espera creciente solo errores transitorios", async () => {
    let n = 0;
    expect(await conReintentos(async () => { n += 1; if (n < 3) throw Object.assign(new Error("x"), { status: 503 }); return "ok"; }, 3, 1)).toBe("ok");
    let m = 0;
    await expect(conReintentos(async () => { m += 1; throw Object.assign(new Error("x"), { status: 400 }); }, 3, 1)).rejects.toThrow();
    expect(m).toBe(1);
  });
});

describe("conciliación (9.4.7)", () => {
  const datos = (d: Partial<DatosConciliacion> = {}): DatosConciliacion => ({
    pagosNoFinales: async () => [], pedidosRecientesSinPago: async () => [], pagosInternos: async () => new Map(),
    pagosAprobadosInternos: async () => [], reembolsosRegistrados: async () => [], ...d,
  });
  it("frecuente: detecta avisos perdidos buscando por referencia y lo registra", async () => {
    const llamadas: [string, Record<string, unknown>][] = [];
    const rpc: Rpc = async (fn, args) => { llamadas.push([fn, args]); return { data: { resultado: "aplicado", efecto: "pedido_pagado", anomalia: "ninguna" }, error: null }; };
    const r = await ejecutarConciliacion("frecuente", pasarelaFalsa([pagoMp()]), datos({ pedidosRecientesSinPago: async () => ["ZM-ABCDEFGH23"] }), rpc);
    expect(r.resultado).toBe("con_diferencias");
    expect(r.diferencias).toEqual([{ tipo: "aviso_perdido", mp_payment_id: "111" }]);
    expect(llamadas.map((l) => l[0])).toEqual(["procesar_estado_pago", "registrar_conciliacion"]);
    expect(llamadas[0][1].p_origen).toBe("conciliacion");
  });
  it("completa: pagos desconocidos, cambios en consola y reembolsos no confirmados", async () => {
    const rpc: Rpc = async (fn) => ({ data: fn === "registrar_conciliacion" ? "id" : { resultado: "aplicado", efecto: "ninguno", anomalia: "ninguna" }, error: null });
    const pagos = [pagoMp({ id: "1" }), pagoMp({ id: "2", estado: "reembolsado" }), pagoMp({ id: "3" }), pagoMp({ id: "4" })];
    const pasarela = pasarelaFalsa(pagos, { buscarPorRango: vi.fn(async () => [pagos[0], pagos[1]]) });
    const r = await ejecutarConciliacion("completa", pasarela, datos({
      pagosInternos: async () => new Map([["2", { estado: "aprobado", mpFecha: "2026-12-21T12:00:00.000Z", resolucionTardia: "no_aplica" }]]),
      pagosAprobadosInternos: async () => ["2", "3"],
      reembolsosRegistrados: async () => ["4"],
    }), rpc);
    expect(r.diferencias).toEqual([
      { tipo: "pago_desconocido", mp_payment_id: "1" },
      { tipo: "estado_atrasado", mp_payment_id: "2" },
      { tipo: "cambio_en_consola", mp_payment_id: "3" },
      { tipo: "reembolso_no_confirmado", mp_payment_id: "4" },
    ]);
  });
  it("si la API falla, registra la ejecución con error", async () => {
    const llamadas: Record<string, unknown>[] = [];
    const rpc: Rpc = async (_fn, args) => { llamadas.push(args); return { data: "id", error: null }; };
    const pasarela = pasarelaFalsa([], { buscarPorRango: vi.fn(async () => { throw new Error("timeout"); }) });
    const r = await ejecutarConciliacion("completa", pasarela, datos(), rpc);
    expect(r.resultado).toBe("error");
    expect(llamadas.at(-1)?.p_resultado).toBe("error");
  });
});
