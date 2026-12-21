import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Revisión automática: el código de la tienda pública nunca lee costos, márgenes ni documentos de origen. */
const raiz = path.resolve(__dirname, "../..");
function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("separación tienda pública / datos privados", () => {
  const publicos = [
    ...archivos(path.join(raiz, "app/(tienda)")), ...archivos(path.join(raiz, "components/tienda")),
    path.join(raiz, "lib/tienda.ts"), path.join(raiz, "lib/carrito.ts"),
    ...archivos(path.join(raiz, "app/api/carrito")), ...archivos(path.join(raiz, "app/api/checkout")),
    ...archivos(path.join(raiz, "app/api/pedido-whatsapp")), ...archivos(path.join(raiz, "app/api/pedido")),
  ];
  it("hay archivos para revisar", () => expect(publicos.length).toBeGreaterThan(10));
  it.each(publicos.map((p) => [path.relative(raiz, p), p]))("%s no toca costos ni documentos", (_n, p) => {
    const t = readFileSync(p, "utf8");
    expect(t).not.toMatch(/product_costs|costo_centavos|cambiar_costo|calcularMargen|product_documents|documentos-origen/);
  });
  it("ninguna credencial lleva el prefijo NEXT_PUBLIC_", () => {
    const todo = archivos(path.join(raiz, "lib")).concat(archivos(path.join(raiz, "app"))).map((p) => readFileSync(p, "utf8")).join("\n");
    expect(todo).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(SERVICE|SECRET|TOKEN|ACCESS)/);
    const ejemplo = readFileSync(path.join(raiz, ".env.example"), "utf8");
    expect(ejemplo).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(SERVICE|SECRET|TOKEN|ACCESS)/);
    expect(ejemplo).not.toMatch(/=\s*(eyJ|APP_USR-|TEST-)/);
  });
});
