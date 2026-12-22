import Link from "next/link";
import Image from "next/image";
import { formatearPrecio } from "@/lib/dinero";
import { urlFoto } from "@/lib/supabase/storage";
import type { ProductoCatalogo } from "@/lib/tienda";

export function TarjetaProducto({ p }: { p: ProductoCatalogo }) {
  const foto = urlFoto(p.imagen_principal);
  const agotado = p.disponible_total <= 0;
  const talles = p.talles_con_stock ?? [];
  return (
    <Link href={`/producto/${p.slug}`} className="group flex flex-col overflow-hidden rounded-md bg-papel ring-1 ring-linea transition-shadow hover:ring-2 hover:ring-tinta">
      <div className="relative aspect-square bg-papel">
        {foto ? (
          <Image src={foto} alt={p.imagen_alt || p.nombre} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className="object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-gris">Sin foto</div>
        )}
        {agotado && p.precio_venta_centavos !== null && <span className="absolute left-2 top-2 rounded bg-tinta px-2 py-1 text-xs font-bold text-papel">Sin stock</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        {p.marca && <p className="text-sm text-gris">{p.marca}</p>}
        <h3 className="font-semibold leading-snug group-hover:underline">{p.nombre}</h3>
        {talles.length > 0 && <p className="text-sm text-gris">Talles {talles.join(", ")}</p>}
        {p.precio_venta_centavos ? (
          <p className="mt-auto pt-2 font-cartel text-2xl font-extrabold leading-none">{formatearPrecio(p.precio_venta_centavos)}</p>
        ) : (
          <p className="mt-auto pt-2 font-cartel text-xl font-extrabold leading-none">Consultar precio</p>
        )}
      </div>
    </Link>
  );
}
