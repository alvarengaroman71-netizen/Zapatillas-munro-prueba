import Link from "next/link";
import { clienteSesion } from "@/lib/supabase/servidor";
import { minutosHasta } from "@/lib/tiempo";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));

type Reserva = { id: string; cantidad: number; estado: string; expira_en: string; actualizado_en: string; orders: { id: string; codigo_publico: string; canal: string } | null; product_variants: { sizes: { codigo: string } | null; products: { nombre: string } | null } | null };

export default async function Reservas() {
  const sb = await clienteSesion();
  const [activas, liberadas] = await Promise.all([
    sb.from("reservas").select("id, cantidad, estado, expira_en, actualizado_en, orders(id, codigo_publico, canal), product_variants(sizes(codigo), products(nombre))").eq("estado", "activa").order("expira_en").limit(200),
    sb.from("reservas").select("id, cantidad, estado, expira_en, actualizado_en, orders(id, codigo_publico, canal), product_variants(sizes(codigo), products(nombre))").eq("estado", "liberada").order("actualizado_en", { ascending: false }).limit(50),
  ]);
  const lista = (filas: Reserva[], titulo: string, vacio: string) => (
    <section className="space-y-2">
      <h2 className="subtitulo">{titulo}</h2>
      {filas.length === 0 ? <p className="aviso">{vacio}</p> : (
        <ul className="divide-y divide-linea border border-linea bg-papel text-sm">
          {filas.map((r) => {
            const min = minutosHasta(r.expira_en);
            return (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 p-2">
                <span>{r.cantidad} × {r.product_variants?.products?.nombre} · talle {r.product_variants?.sizes?.codigo}</span>
                <span>{r.orders && <Link href={`/admin/pedidos/${r.orders.id}`} className="underline">{r.orders.codigo_publico}</Link>} · {r.estado === "activa" ? (min > 0 ? `vence en ${min >= 60 ? `${Math.floor(min / 60)} h` : `${min} min`}` : "vencida, se libera en breve") : `liberada ${fecha(r.actualizado_en)}`}{r.estado === "activa" && min > 0 && min <= 120 ? " ⚠" : ""}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
  return (
    <>
      <h1 className="titulo">Reservas</h1>
      <p className="text-sm text-gris">Las reservas apartan stock mientras el cliente paga (30 min) o hasta que confirmes su pedido por WhatsApp (24 h). ⚠ = vence en menos de 2 horas.</p>
      {lista((activas.data ?? []) as unknown as Reserva[], "Activas", "No hay reservas activas.")}
      {lista((liberadas.data ?? []) as unknown as Reserva[], "Liberadas recientes", "No hay reservas liberadas.")}
    </>
  );
}
