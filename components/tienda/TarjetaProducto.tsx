import Link from "next/link";
import Image from "next/image";
import { formatearPrecio } from "@/lib/dinero";
import { urlFoto } from "@/lib/supabase/storage";
import type { ProductoCatalogo } from "@/lib/tienda";

export function TarjetaProducto({ p }: { p: ProductoCatalogo }) {
  const foto = urlFoto(p.imagen_principal);
  const agotado = p.disponible_total <= 0;
  return (
    <Link href={`/producto/${p.slug}`} className="group block border border-linea bg-papel transition hover:border-tinta">
      <div className="relative aspect-square bg-humo">
        {foto ? (
          <Image src={foto} alt={p.imagen_alt || p.nombre} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs uppercase text-gris">Sin foto</div>
        )}
        {agotado && <span className="absolute left-2 top-2 bg-tinta px-2 py-1 text-xs font-bold uppercase text-papel">Sin stock</span>}
      </div>
      <div className="p-3">
        <p className="text-xs uppercase tracking-wide text-gris">{p.marca ?? "Genérico"} · {p.categoria}</p>
        <h3 className="mt-1 font-bold leading-tight group-hover:underline">{p.nombre}</h3>
        <p className="mt-2 text-lg font-black">{formatearPrecio(p.precio_venta_centavos)}</p>
      </div>
    </Link>
  );
}
