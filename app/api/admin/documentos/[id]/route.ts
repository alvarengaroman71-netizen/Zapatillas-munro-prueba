import { z } from "zod";
import { clienteSesion, clienteServicio } from "@/lib/supabase/servidor";

/**
 * Abre un documento de origen: verifica al owner (y audita) con su sesión y recién entonces
 * emite un enlace firmado de 60 segundos al bucket privado (Parte 1, 6.4 y 7.2 mecanismo 10).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("No encontrado", { status: 404 });
  const sesion = await clienteSesion();
  const { data: ruta, error } = await sesion.rpc("registrar_acceso_documento", { p_documento: id });
  if (error || !ruta) return new Response("No autorizado", { status: 403 });
  const { data, error: e2 } = await clienteServicio().storage.from("documentos-origen").createSignedUrl(ruta as string, 60);
  if (e2 || !data) return new Response("No se pudo abrir el documento", { status: 500 });
  return Response.redirect(data.signedUrl, 302);
}
