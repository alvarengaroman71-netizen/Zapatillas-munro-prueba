import { env } from "@/lib/env";

/** URL pública de una foto del bucket fotos-productos. */
export function urlFoto(ruta: string | null | undefined): string | null {
  if (!ruta || !env.supabaseUrl) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/fotos-productos/${ruta.split("/").map(encodeURIComponent).join("/")}`;
}
