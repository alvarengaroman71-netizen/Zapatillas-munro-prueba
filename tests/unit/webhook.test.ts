import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Simulamos la base (rpc) y la pasarela: la ruta real corre sin red.
const llamadas: [string, Record<string, unknown>][] = [];
let resultadoProceso: { data: unknown; error: { message: string } | null } = { data: { resultado: "aplicado", efecto: "pedido_pagado", anomalia: "ninguna" }, error: null };
let fallaPasarela = false;

vi.mock("@/lib/env", () => ({
  env: { mpWebhookSecret: "secreto-de-prueba", supabaseServiceRoleKey: "x", siteUrl: "https://x.test", mpAccessToken: "TEST" },
  integraciones: { mercadoPago: () => true, supabaseServidor: () => true },
}));
vi.mock("@/lib/supabase/servidor", () => ({ clienteServicio: () => ({}) }));
vi.mock("@/lib/mercadopago/servidor", () => ({
  pasarelaConfigurada: () => ({
    obtenerPago: async (id: string) => {
      if (fallaPasarela) throw new Error("timeout");
      return { id, estado: "aprobado", estadoMp: "approved", detalle: null, montoCentavos: 100, moneda: "ARS", reembolsadoCentavos: 0, fechaActualizacion: "2026-12-21T12:00:00.000Z", referenciaPedido: "ZM-ABCDEFGH23" };
    },
  }),
  rpcDe: () => async (fn: string, args: Record<string, unknown>) => {
    llamadas.push([fn, args]);
    if (fn === "registrar_notificacion_mp") return { data: "notif-1", error: null };
    if (fn === "procesar_estado_pago") return resultadoProceso;
    return { data: null, error: null };
  },
}));

const { POST } = await import("@/app/api/webhooks/mercadopago/route");

function aviso(dataId: string, opciones: { firma?: string | null; tipo?: string } = {}) {
  const ts = String(Math.floor(Date.now() / 1000));
  const firma = opciones.firma !== undefined ? opciones.firma
    : `ts=${ts},v1=${createHmac("sha256", "secreto-de-prueba").update(`id:${dataId};request-id:req-9;ts:${ts};`).digest("hex")}`;
  const headers: Record<string, string> = { "x-request-id": "req-9", "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` };
  if (firma) headers["x-signature"] = firma;
  // El cuerpo intenta engañar con otro estado: la ruta debe ignorarlo.
  return new Request(`https://x.test/api/webhooks/mercadopago?data.id=${dataId}&type=${opciones.tipo ?? "payment"}`, {
    method: "POST", headers, body: JSON.stringify({ type: "payment", data: { id: dataId }, status: "approved", transaction_amount: 999999 }),
  });
}

describe("webhook de Mercado Pago", () => {
  beforeEach(() => { llamadas.length = 0; fallaPasarela = false; resultadoProceso = { data: { resultado: "aplicado", efecto: "pedido_pagado", anomalia: "ninguna" }, error: null }; });

  it("con firma válida registra el aviso, consulta la API y procesa", async () => {
    const r = await POST(aviso("555"));
    expect(r.status).toBe(200);
    expect(llamadas.map((l) => l[0])).toEqual(["registrar_notificacion_mp", "procesar_estado_pago", "actualizar_notificacion_mp"]);
    expect(llamadas[0][1]).toMatchObject({ p_firma_valida: true, p_mp_payment_id: "555" });
    expect(llamadas[1][1]).toMatchObject({ p_monto_centavos: 100, p_origen: "webhook" }); // monto de la API, no del cuerpo
    expect(llamadas[2][1]).toMatchObject({ p_estado: "procesada" });
  });
  it("sin firma o con firma inválida responde 401 y no procesa", async () => {
    for (const firma of [null, "ts=1,v1=deadbeef"]) {
      llamadas.length = 0;
      const r = await POST(aviso("555", { firma }));
      expect(r.status).toBe(401);
      expect(llamadas.map((l) => l[0])).toEqual(["registrar_notificacion_mp"]);
      expect(llamadas[0][1]).toMatchObject({ p_firma_valida: false });
    }
  });
  it("si falla la consulta o la base, responde error para que Mercado Pago reintente", async () => {
    fallaPasarela = true;
    expect((await POST(aviso("556"))).status).toBe(500);
    expect(llamadas.at(-1)?.[1]).toMatchObject({ p_estado: "error" });
    fallaPasarela = false;
    resultadoProceso = { data: null, error: { message: "lock timeout" } };
    expect((await POST(aviso("557"))).status).toBe(500);
  });
  it("descarta avisos que no son de pagos", async () => {
    const r = await POST(aviso("558", { tipo: "merchant_order" }));
    expect(r.status).toBe(200);
    expect(llamadas.at(-1)?.[1]).toMatchObject({ p_estado: "descartada" });
  });
});
