import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { productoPorSlug } from "@/lib/tienda";
import { formatearPrecio } from "@/lib/dinero";
import { urlFoto } from "@/lib/supabase/storage";
import { SelectorTalle } from "@/components/tienda/SelectorTalle";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const r = await productoPorSlug(slug);
  return r ? { title: r.producto.nombre, description: r.producto.descripcion.slice(0, 150) } : { title: "Producto" };
}

export default async function Producto({ params }: { params: Params }) {
  const { slug } = await params;
  const r = await productoPorSlug(slug);
  if (!r) notFound();
  const { producto: p, imagenes, variantes } = r;
  const leyenda = p.situacion_origen === "marca_verificada"
    ? `Producto ${p.marca} con documentación de origen revisada.`
    : "Producto genérico sin marca, con origen acreditado.";

  return (
    <article className="grid gap-8 md:grid-cols-2">
      <div className="space-y-2">
        {imagenes.length === 0 ? (
          <div className="flex aspect-square items-center justify-center bg-humo text-sm uppercase text-gris">Sin foto</div>
        ) : (
          imagenes.map((img, i) => (
            <div key={img.storage_path} className="relative aspect-square bg-humo">
              <Image src={urlFoto(img.storage_path)!} alt={img.alt_text || p.nombre} fill priority={i === 0} sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" />
            </div>
          ))
        )}
      </div>
      <div className="space-y-5 md:sticky md:top-32 md:self-start">
        <p className="text-sm uppercase tracking-wide text-gris">{p.marca ?? "Genérico"} · {p.categoria}</p>
        <h1 className="titulo">{p.nombre}</h1>
        {(p.modelo || p.colorway) && <p className="text-gris">{[p.modelo, p.colorway].filter(Boolean).join(" · ")}</p>}
        <p className="text-3xl font-black">{formatearPrecio(p.precio_venta_centavos)}</p>
        {variantes.length > 0 ? (
          <SelectorTalle variantes={variantes} nombre={p.nombre} slug={p.slug} />
        ) : (
          <p className="aviso">Sin talles disponibles por ahora.</p>
        )}
        {p.descripcion && <div className="whitespace-pre-line border-t border-linea pt-4 text-sm leading-relaxed">{p.descripcion}</div>}
        <p className="text-xs text-gris">{leyenda}</p>
      </div>
    </article>
  );
}
