import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { productoPorSlug, configuracionPublica } from "@/lib/tienda";
import { enlaceWhatsapp } from "@/lib/whatsapp";
import { env } from "@/lib/env";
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
  const { producto: p, imagenes, variantes, colores } = r;
  let consulta: string | null = null;
  if (p.precio_venta_centavos === null) {
    const conf = await configuracionPublica();
    if (conf?.whatsapp_numero) {
      const mensaje = `Hola! Quiero consultar el precio y los talles de ${p.nombre}.\n${env.siteUrl}/producto/${p.slug}`;
      try { consulta = enlaceWhatsapp(conf.whatsapp_numero, mensaje); } catch { consulta = null; }
    }
  }
  const leyenda = p.situacion_origen === "marca_verificada"
    ? `Producto ${p.marca} con documentación de origen revisada.`
    : p.situacion_origen === "generico_legitimo" ? "Producto genérico sin marca, con origen acreditado." : null;

  return (
    <article className="grid gap-8 md:grid-cols-2">
      <div className="space-y-2">
        {imagenes.length === 0 ? (
          <div className="flex aspect-square items-center justify-center rounded-md bg-papel text-sm text-gris">Sin foto</div>
        ) : (
          imagenes.map((img, i) => (
            <div key={img.storage_path} className="overflow-hidden rounded-md bg-papel">
              {/* La foto se muestra entera, con su propia forma: los catálogos traen texto y talles en los costados. */}
              <Image src={urlFoto(img.storage_path)!} alt={img.alt_text || p.nombre} width={1600} height={1000} priority={i === 0} sizes="(max-width: 768px) 100vw, 50vw" className="h-auto max-h-[80vh] w-full object-contain" />
            </div>
          ))
        )}
      </div>
      <div className="space-y-5 md:sticky md:top-24 md:self-start">
        <nav aria-label="Ubicación" className="text-sm text-gris">
          <Link href={`/catalogo?categoria=${p.categoria_slug}`} className="underline-offset-4 hover:underline">{p.categoria}</Link>
          {p.marca && p.marca_slug && p.marca !== p.categoria && <> / <Link href={`/catalogo?marca=${p.marca_slug}`} className="underline-offset-4 hover:underline">{p.marca}</Link></>}
        </nav>
        <h1 className="titulo">{p.nombre}</h1>
        {colores.length > 1 ? (
          <nav aria-label="Colores" className="space-y-2">
            <p className="text-sm font-semibold">Elegí el color: {colores.find((c) => c.slug === p.slug)?.etiqueta ?? p.colorway}</p>
            <ul className="flex flex-wrap gap-2">
              {colores.map((c) => (
                <li key={c.slug}>
                  <Link href={`/producto/${c.slug}`} scroll={false} aria-current={c.slug === p.slug ? "page" : undefined}
                    className={`inline-flex rounded-md px-3 py-2 text-sm font-semibold ring-1 ${c.slug === p.slug ? "bg-tinta text-papel ring-tinta" : "bg-papel ring-linea hover:ring-tinta"}`}>
                    {c.etiqueta}
                  </Link>
                </li>
              ))}
            </ul>
            {p.descripcion && <p className="whitespace-pre-line text-sm">{p.descripcion}</p>}
          </nav>
        ) : (
          p.colorway && <p className="text-gris">Color: {p.colorway}</p>
        )}
        {p.precio_venta_centavos ? (
          <>
            <p className="font-cartel text-5xl font-black leading-none">{formatearPrecio(p.precio_venta_centavos)}</p>
            {variantes.length > 0 ? (
              <SelectorTalle variantes={variantes} nombre={p.nombre} slug={p.slug} />
            ) : (
              <p className="aviso">Sin talles disponibles por ahora.</p>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <p className="font-cartel text-4xl font-black leading-none">Consultar precio</p>
            {p.talles_con_stock.length > 0 && <p className="text-gris">Talles disponibles: {p.talles_con_stock.join(", ")}</p>}
            {consulta ? (
              <a href={consulta} target="_blank" rel="noopener noreferrer" className="boton w-full sm:w-auto">Consultar precio y talles por WhatsApp</a>
            ) : (
              <p className="aviso">Escribinos para saber el precio y los talles.</p>
            )}
          </div>
        )}
        {p.descripcion && colores.length <= 1 && <div className="whitespace-pre-line border-t border-linea pt-4 text-sm leading-relaxed">{p.descripcion}</div>}
        {leyenda && <p className="text-xs text-gris">{leyenda}</p>}
      </div>
    </article>
  );
}
