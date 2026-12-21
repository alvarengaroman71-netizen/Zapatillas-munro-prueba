import { describe, expect, it } from "vitest";
import { armarMensajeWhatsapp, enlaceWhatsapp } from "@/lib/whatsapp";
import { crearSlug } from "@/lib/slug";
import { detectarTipo } from "@/lib/archivos";
import { permitir, reiniciarLimites } from "@/lib/rate-limit";
import { autorizadoJob } from "@/lib/jobs";
import { mensajeError, codigoError } from "@/lib/errores";
import { normalizarEstado } from "@/lib/mercadopago/estados";
import { pedidoNuevo, pedidoWeb, codigoPedido } from "@/lib/validaciones";

describe("WhatsApp", () => {
  it("arma el mensaje con código, productos, talles, cantidades, total y contacto", () => {
    const m = armarMensajeWhatsapp({
      codigo: "ZM-ABCDEFGH23", items: [{ nombre: "Urbana", talle: "40", cantidad: 2, precioUnitarioCentavos: 5000000 }],
      totalCentavos: 10000000, nombre: "Ana", telefono: "11 5555 5555", notas: "Timbre 2", urlSeguimiento: "https://x.test/pedido/ZM-ABCDEFGH23",
    });
    expect(m).toContain("ZM-ABCDEFGH23");
    expect(m).toContain("2 x Urbana · talle 40");
    expect(m).toMatch(/Total: \$\s?100\.000/);
    expect(m).toContain("Nombre: Ana");
    expect(m).toContain("Notas: Timbre 2");
  });
  it("crea el enlace wa.me solo con dígitos", () => {
    expect(enlaceWhatsapp("+54 9 11 1234-5678", "hola y chau")).toBe("https://wa.me/5491112345678?text=hola%20y%20chau");
    expect(() => enlaceWhatsapp("123", "x")).toThrow();
  });
});

describe("utilidades", () => {
  it("crea slugs", () => {
    expect(crearSlug("Zapatilla Ñandú 90 ")).toBe("zapatilla-nandu-90");
    expect(crearSlug("  High-Top  Retro!! ")).toBe("high-top-retro");
  });
  it("reconoce el tipo real de los archivos", () => {
    expect(detectarTipo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectarTipo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectarTipo(new TextEncoder().encode("%PDF-1.7 ..."))).toBe("application/pdf");
    expect(detectarTipo(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(detectarTipo(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
  it("limita intentos por ventana", () => {
    reiniciarLimites();
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(permitir("k", 3, 1000, t + i)).toBe(true);
    expect(permitir("k", 3, 1000, t + 10)).toBe(false);
    expect(permitir("k", 3, 1000, t + 2000)).toBe(true);
  });
  it("las rutas programadas exigen CRON_SECRET", () => {
    const req = (h?: string) => new Request("https://x.test", { headers: h ? { authorization: h } : {} });
    const secreto = "s".repeat(32);
    expect(autorizadoJob(req(`Bearer ${secreto}`), secreto)).toBe(true);
    expect(autorizadoJob(req(`Bearer otro`), secreto)).toBe(false);
    expect(autorizadoJob(req(), secreto)).toBe(false);
    expect(autorizadoJob(req("Bearer corto"), "corto")).toBe(false);
    expect(autorizadoJob(req(`Bearer ${secreto}`), undefined)).toBe(false);
  });
  it("traduce errores de la base", () => {
    expect(mensajeError(new Error("zm:sin_stock"))).toMatch(/stock/);
    expect(codigoError({ message: "zm:no_autorizado" })).toBe("no_autorizado");
    expect(mensajeError(new Error("algo raro"))).toMatch(/No se pudo/);
  });
  it("normaliza estados de Mercado Pago", () => {
    expect(normalizarEstado("approved")).toBe("aprobado");
    expect(normalizarEstado("in_process")).toBe("en_proceso");
    expect(normalizarEstado("charged_back")).toBe("contracargo");
    expect(normalizarEstado("in_mediation")).toBeNull();
  });
});

describe("validaciones", () => {
  const base = {
    items: [{ variante_id: "6f1c1a52-1b6a-4a8e-9a8e-6f1c1a521b6a", cantidad: 1 }],
    cliente: { nombre: "Ana", telefono: "11 5555 5555", email: "", notas: "", consentimiento: true },
    clave: "a".repeat(32),
  };
  it("exige consentimiento y datos válidos", () => {
    expect(pedidoNuevo.safeParse(base).success).toBe(true);
    expect(pedidoNuevo.safeParse({ ...base, cliente: { ...base.cliente, consentimiento: false } }).success).toBe(false);
    expect(pedidoNuevo.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(pedidoNuevo.safeParse({ ...base, items: [{ ...base.items[0], cantidad: 11 }] }).success).toBe(false);
    expect(pedidoWeb.safeParse(base).success).toBe(false); // la compra web exige email
    expect(pedidoWeb.safeParse({ ...base, cliente: { ...base.cliente, email: "a@b.co" } }).success).toBe(true);
  });
  it("valida el código público", () => {
    expect(codigoPedido.safeParse("ZM-ABCDEFGH23").success).toBe(true);
    expect(codigoPedido.safeParse("ZM-abc").success).toBe(false);
  });
});
