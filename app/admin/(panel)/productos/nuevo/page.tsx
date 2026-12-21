import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { crearProducto } from "../../../acciones";
import { CamposProducto } from "@/components/admin/CamposProducto";
import { Mensaje } from "@/components/admin/Mensaje";

export default async function NuevoProducto({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin/productos");
  const sb = await clienteSesion();
  const [c, m, t] = await Promise.all([
    sb.from("categories").select("id, nombre").order("orden"),
    sb.from("brands").select("id, nombre").order("nombre"),
    sb.from("sizes").select("id, codigo, sistema").order("orden"),
  ]);
  return (
    <>
      <h1 className="titulo">Nuevo producto</h1>
      <Mensaje sp={sp} />
      <p className="aviso">El producto se crea <b>oculto</b>. Se puede publicar recién cuando su origen esté verificado (paso Origen de la ficha).</p>
      <form action={crearProducto} className="space-y-4 border border-linea bg-papel p-4">
        <CamposProducto categorias={c.data ?? []} marcas={m.data ?? []} />
        <div>
          <label className="etiqueta" htmlFor="precio">Precio de venta en pesos</label>
          <input id="precio" name="precio" inputMode="decimal" className="campo max-w-xs" placeholder="Ej.: 89.990" />
        </div>
        <fieldset>
          <legend className="etiqueta">Talles que vas a vender</legend>
          <div className="flex flex-wrap gap-2">
            {(t.data ?? []).map((x) => (
              <label key={x.id} className="flex items-center gap-1 border border-linea px-2 py-1 text-sm">
                <input type="checkbox" name="talles" value={x.id} /> {x.codigo} {x.sistema}
              </label>
            ))}
          </div>
        </fieldset>
        <button className="boton">Crear producto</button>
      </form>
    </>
  );
}
