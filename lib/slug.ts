/** Convierte un nombre en un slug para la dirección web: "Zapatilla Ñandú 90" → "zapatilla-nandu-90". */
export function crearSlug(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}
