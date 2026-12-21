import "server-only";
import MercadoPagoConfig, { Payment, Preference } from "mercadopago";
import { montoMpACentavos, centavosAMontoMp } from "@/lib/dinero";
import { normalizarEstado, type EstadoPago } from "./estados";

/** Pago tal como lo informa la API oficial, ya convertido a centavos. */
export type PagoMp = {
  id: string;
  estado: EstadoPago | null;
  estadoMp: string;
  detalle: string | null;
  montoCentavos: number;
  moneda: string;
  reembolsadoCentavos: number;
  fechaActualizacion: string;
  referenciaPedido: string | null;
};

export type ItemPreferencia = { id: string; titulo: string; cantidad: number; precioUnitarioCentavos: number };

/** Interfaz de la pasarela: permite probar el procesamiento sin llamar a Mercado Pago. */
export interface Pasarela {
  obtenerPago(id: string): Promise<PagoMp>;
  buscarPorReferencia(referencia: string): Promise<PagoMp[]>;
  buscarPorRango(desde: Date, hasta: Date): Promise<PagoMp[]>;
  crearPreferencia(p: {
    codigo: string; items: ItemPreferencia[]; email: string | null; expiraEn: Date; urlSitio: string;
  }): Promise<{ id: string; urlPago: string }>;
}

type RespuestaPago = {
  id?: number | string; status?: string; status_detail?: string; transaction_amount?: number; currency_id?: string;
  transaction_amount_refunded?: number; date_last_updated?: string; external_reference?: string;
};

export function convertirPago(p: RespuestaPago): PagoMp {
  if (p.id === undefined || p.id === null) throw new Error("respuesta_sin_id");
  if (!p.date_last_updated) throw new Error("respuesta_sin_fecha");
  return {
    id: String(p.id),
    estado: normalizarEstado(p.status),
    estadoMp: p.status ?? "desconocido",
    detalle: p.status_detail ?? null,
    montoCentavos: montoMpACentavos(p.transaction_amount ?? 0),
    moneda: p.currency_id ?? "",
    reembolsadoCentavos: montoMpACentavos(p.transaction_amount_refunded ?? 0),
    fechaActualizacion: new Date(p.date_last_updated).toISOString(),
    referenciaPedido: p.external_reference ?? null,
  };
}

/** Reintenta con espera creciente ante errores de conexión, límites de uso o fallas del servidor de Mercado Pago. */
export async function conReintentos<T>(fn: () => Promise<T>, intentos = 3, esperaMs = 400): Promise<T> {
  let ultimo: unknown;
  for (let i = 0; i < intentos; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      const estado = (e as { status?: number; statusCode?: number }).status ?? (e as { statusCode?: number }).statusCode;
      const reintentable = estado === undefined || estado === 429 || estado >= 500;
      if (!reintentable || i === intentos - 1) break;
      await new Promise((r) => setTimeout(r, esperaMs * 2 ** i));
    }
  }
  throw ultimo;
}

export function crearPasarelaMercadoPago(accessToken: string): Pasarela {
  const config = new MercadoPagoConfig({ accessToken, options: { timeout: 8000 } });
  const pagos = new Payment(config);
  const preferencias = new Preference(config);

  return {
    async obtenerPago(id) {
      const r = await conReintentos(() => pagos.get({ id }));
      return convertirPago(r as RespuestaPago);
    },
    async buscarPorReferencia(referencia) {
      const r = await conReintentos(() => pagos.search({ options: { external_reference: referencia } }));
      return (r.results ?? []).filter((x) => x.date_last_updated).map((x) => convertirPago(x as RespuestaPago));
    },
    async buscarPorRango(desde, hasta) {
      const salida: PagoMp[] = [];
      let offset = 0;
      // Paginado con tope para respetar los límites de uso de la API.
      for (let pagina = 0; pagina < 20; pagina++) {
        const r = await conReintentos(() => pagos.search({
          options: {
            range: "date_last_updated", begin_date: desde.toISOString(), end_date: hasta.toISOString(),
            limit: 50, offset, sort: "date_last_updated", criteria: "desc",
          } as Record<string, string | number>,
        }));
        const lista = r.results ?? [];
        salida.push(...lista.filter((x) => x.date_last_updated).map((x) => convertirPago(x as RespuestaPago)));
        if (lista.length < 50) break;
        offset += 50;
      }
      return salida;
    },
    async crearPreferencia({ codigo, items, email, expiraEn, urlSitio }) {
      const r = await conReintentos(() => preferencias.create({
        body: {
          external_reference: codigo,
          items: items.map((i) => ({
            id: i.id, title: i.titulo, quantity: i.cantidad, currency_id: "ARS", unit_price: centavosAMontoMp(i.precioUnitarioCentavos),
          })),
          payer: email ? { email } : undefined,
          notification_url: `${urlSitio}/api/webhooks/mercadopago`,
          back_urls: {
            success: `${urlSitio}/pedido/${codigo}`, pending: `${urlSitio}/pedido/${codigo}`, failure: `${urlSitio}/pedido/${codigo}`,
          },
          auto_return: "approved",
          expires: true,
          expiration_date_from: new Date().toISOString(),
          expiration_date_to: expiraEn.toISOString(),
          statement_descriptor: "ZAPATILLAS MUNRO",
        },
        requestOptions: { idempotencyKey: `pref-${codigo}-${Math.floor(Date.now() / 60000)}` },
      }));
      if (!r.id || !r.init_point) throw new Error("preferencia_sin_url");
      return { id: r.id, urlPago: r.init_point };
    },
  };
}
