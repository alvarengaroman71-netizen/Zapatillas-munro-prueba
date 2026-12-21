import { describe, expect, it } from "vitest";
import { formatearPrecio, pesosACentavos, montoMpACentavos, centavosAMontoMp, calcularMargen } from "@/lib/dinero";

describe("dinero (centavos enteros)", () => {
  it("convierte lo que escribe una persona a centavos", () => {
    expect(pesosACentavos("89.990")).toBe(8999000);
    expect(pesosACentavos("89990")).toBe(8999000);
    expect(pesosACentavos("$ 89.990,5")).toBe(8999050);
    expect(pesosACentavos("1.234.567,89")).toBe(123456789);
    expect(pesosACentavos("0,01")).toBe(1);
    for (const malo of ["", "abc", "1,234", "12.34", "1.2.3", "-5", "10,123"]) expect(pesosACentavos(malo)).toBeNull();
  });
  it("convierte montos de Mercado Pago sin errores de coma flotante", () => {
    expect(montoMpACentavos(0.1 + 0.2)).toBe(30);
    expect(montoMpACentavos(89990)).toBe(8999000);
    expect(montoMpACentavos(89990.5)).toBe(8999050);
    expect(montoMpACentavos("1234.56")).toBe(123456);
    expect(() => montoMpACentavos("1.234")).toThrow();
    expect(centavosAMontoMp(8999050)).toBe(89990.5);
    expect(centavosAMontoMp(1)).toBe(0.01);
  });
  it("formatea en pesos argentinos", () => {
    expect(formatearPrecio(8999000).replace(/\s/g, " ")).toMatch(/\$ ?89\.990/);
    expect(formatearPrecio(8999050)).toMatch(/89\.990,5/);
  });
  it("calcula el margen", () => {
    expect(calcularMargen(10000, 6000)).toEqual({ margenCentavos: 4000, porcentaje: 40 });
    expect(calcularMargen(3000, 1000).porcentaje).toBe(66.67);
    expect(calcularMargen(0, 100).porcentaje).toBe(0);
  });
});
