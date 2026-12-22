import Link from "next/link";
import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { ImportarFotos } from "@/components/admin/ImportarFotos";

export default async function Importar() {
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin/productos");
  const sb = await clienteSesion();
  const [c, m] = await Promise.all([
    sb.from("categories").select("id, nombre").order("orden"),
    sb.from("brands").select("id, nombre").order("nombre"),
  ]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="titulo">Importar fotos de una carpeta</h1>
        <Link href="/admin/productos" className="boton-chico">Volver a productos</Link>
      </div>
      <p className="aviso">
        Cada foto crea una zapatilla en <b>borrador</b> (oculta), con esa foto. Después, en cada una, completás nombre, precio,
        talles con stock y el comprobante de origen. Recién ahí se puede publicar.
      </p>
      <ImportarFotos secciones={c.data ?? []} marcas={m.data ?? []} />
    </>
  );
}
