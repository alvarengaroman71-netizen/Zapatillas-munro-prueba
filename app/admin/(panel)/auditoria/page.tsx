import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));
const ENTIDADES = ["products", "product_documents", "product_variants", "product_images", "orders", "payments", "profiles", "configuracion", "brands", "categories"];

export default async function Auditoria({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin");
  const sb = await clienteSesion();
  const pagina = Math.max(0, Number.parseInt(sp.pagina ?? "0", 10) || 0);
  let q = sb.from("audit_log").select("id, usuario_id, actor, accion, entidad, entidad_id, datos, creado_en").order("id", { ascending: false }).range(pagina * 100, pagina * 100 + 99);
  if (sp.entidad && ENTIDADES.includes(sp.entidad)) q = q.eq("entidad", sp.entidad);
  if (sp.accion) q = q.ilike("accion", `%${sp.accion.replace(/[%,()]/g, "").slice(0, 40)}%`);
  if (sp.desde) q = q.gte("creado_en", `${sp.desde}T00:00:00-03:00`);
  if (sp.hasta) q = q.lte("creado_en", `${sp.hasta}T23:59:59-03:00`);
  const [{ data }, perfiles] = await Promise.all([q, sb.from("profiles").select("id, nombre")]);
  const nombres = new Map((perfiles.data ?? []).map((p) => [p.id, p.nombre]));
  const params = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "pagina" && v) as [string, string][]);
  return (
    <>
      <h1 className="titulo">Auditoría</h1>
      <p className="text-sm text-gris">Registro de todo lo que se hizo. No se puede editar ni borrar.</p>
      <form className="flex flex-wrap gap-2">
        <select name="entidad" defaultValue={sp.entidad ?? ""} className="campo max-w-48"><option value="">Todo</option>{ENTIDADES.map((e) => <option key={e} value={e}>{e}</option>)}</select>
        <input name="accion" defaultValue={sp.accion} placeholder="Acción (ej.: precio)" className="campo max-w-48" />
        <input name="desde" type="date" defaultValue={sp.desde} className="campo max-w-44" aria-label="Desde" />
        <input name="hasta" type="date" defaultValue={sp.hasta} className="campo max-w-44" aria-label="Hasta" />
        <button className="boton-claro">Filtrar</button>
      </form>
      <div className="overflow-x-auto border border-linea bg-papel">
        <table className="w-full text-left text-xs">
          <thead className="bg-humo uppercase"><tr><th className="p-2">Fecha</th><th className="p-2">Quién</th><th className="p-2">Acción</th><th className="p-2">Sobre</th><th className="p-2">Datos</th></tr></thead>
          <tbody>{(data ?? []).map((a) => (
            <tr key={a.id} className="border-t border-linea align-top">
              <td className="whitespace-nowrap p-2">{fecha(a.creado_en)}</td>
              <td className="p-2">{a.usuario_id ? nombres.get(a.usuario_id) ?? "usuario" : a.actor}</td>
              <td className="p-2">{a.accion.replaceAll("_", " ")}</td>
              <td className="p-2">{a.entidad}</td>
              <td className="max-w-md break-words p-2 font-mono">{JSON.stringify(a.datos)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="flex gap-2">
        {pagina > 0 && <a className="boton-chico" href={`?${params.toString()}&pagina=${pagina - 1}`}>Anteriores</a>}
        {(data ?? []).length === 100 && <a className="boton-chico" href={`?${params.toString()}&pagina=${pagina + 1}`}>Más viejos</a>}
      </div>
    </>
  );
}
