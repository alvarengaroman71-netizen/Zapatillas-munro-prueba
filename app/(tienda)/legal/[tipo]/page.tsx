import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { configuracionPublica } from "@/lib/tienda";

export const dynamic = "force-dynamic";

const PAGINAS = {
  privacidad: { titulo: "Política de privacidad", campo: "texto_privacidad" },
  terminos: { titulo: "Términos y condiciones", campo: "texto_terminos" },
  garantia: { titulo: "Garantía y devoluciones", campo: "texto_garantia" },
} as const;

export async function generateMetadata({ params }: { params: Promise<{ tipo: string }> }): Promise<Metadata> {
  const { tipo } = await params;
  return { title: PAGINAS[tipo as keyof typeof PAGINAS]?.titulo ?? "Legal" };
}

/** Textos legales: los provee el cliente o su asesor (Parte 1, 8.6) y se cargan desde el panel. */
export default async function Legal({ params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const pagina = PAGINAS[tipo as keyof typeof PAGINAS];
  if (!pagina) notFound();
  const conf = await configuracionPublica();
  const texto = conf?.[pagina.campo];
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="titulo">{pagina.titulo}</h1>
      {texto ? <div className="whitespace-pre-line leading-relaxed">{texto}</div> : <p className="aviso">Este texto está en preparación.</p>}
    </article>
  );
}
