import Link from "next/link";
import { clienteSesion } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { ESTADOS_PEDIDO } from "@/lib/estados";
import { Mensaje } from "@/components/admin/Mensaje";
import { minutosHasta } from "@/lib/tiempo";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));

export default async function Pedidos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const sb = await clienteSesion();
  let q = sb.from("orders").select("id, codigo_publico, estado, canal, total_centavos, cliente_nombre, creado_en, expira_en").order("creado_en", { ascending: false }).limit(200);
  if (sp.estado) q = q.eq("estado", sp.estado);
  if (sp.canal) q = q.eq("canal", sp.canal);
  if (sp.q) {
    const t = sp.q.replace(/[%,()]/g, " ").trim().slice(0, 60);
    q = q.or(`codigo_publico.ilike.%${t}%,cliente_nombre.ilike.%${t}%`);
  }
  const { data } = await q;
  return (
    <>
      <h1 className="titulo">Pedidos</h1>
      <Mensaje sp={sp} />
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Código o nombre" className="campo max-w-xs" />
        <select name="estado" defaultValue={sp.estado ?? ""} className="campo max-w-xs">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_PEDIDO).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}
        </select>
        <select name="canal" defaultValue={sp.canal ?? ""} className="campo max-w-xs">
          <option value="">Web y WhatsApp</option><option value="web">Web</option><option value="whatsapp">WhatsApp</option>
        </select>
        <button className="boton-claro">Filtrar</button>
      </form>
      {(data ?? []).length === 0 ? <p className="aviso">No hay pedidos.</p> : (
        <div className="overflow-x-auto border border-linea bg-papel">
          <table className="w-full text-left text-sm">
            <thead className="bg-humo text-xs uppercase"><tr><th className="p-2">Pedido</th><th className="p-2">Cliente</th><th className="p-2">Canal</th><th className="p-2">Estado</th><th className="p-2">Total</th></tr></thead>
            <tbody>
              {(data ?? []).map((o) => {
                const pendiente = o.estado === "pendiente_pago" || o.estado === "pendiente_confirmacion";
                const restante = minutosHasta(o.expira_en);
                return (
                  <tr key={o.id} className="border-t border-linea">
                    <td className="p-2"><Link href={`/admin/pedidos/${o.id}`} className="font-bold underline">{o.codigo_publico}</Link><br /><span className="text-xs text-gris">{fecha(o.creado_en)}</span></td>
                    <td className="p-2">{o.cliente_nombre}</td>
                    <td className="p-2">{o.canal === "web" ? "Web" : "WhatsApp"}</td>
                    <td className="p-2">{ESTADOS_PEDIDO[o.estado]?.texto}{pendiente && restante > 0 && <span className="block text-xs text-gris">vence en {restante >= 60 ? `${Math.floor(restante / 60)} h ${restante % 60} min` : `${restante} min`}</span>}</td>
                    <td className="p-2">{formatearPrecio(o.total_centavos)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
