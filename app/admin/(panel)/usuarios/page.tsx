import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { Mensaje, Seccion } from "@/components/admin/Mensaje";
import { crearUsuario, cambiarRol } from "../../acciones";
import { integraciones } from "@/lib/env";

export default async function Usuarios({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin");
  const { data } = await (await clienteSesion()).from("profiles").select("id, nombre, rol, activo").order("creado_en");
  return (
    <>
      <h1 className="titulo">Usuarios</h1>
      <Mensaje sp={sp} />
      <Seccion titulo="Personas con acceso" ayuda="Dueño: todo. Ventas: pedidos (confirmar, cancelar, estados). Stock: fotos, talles y stock. Solo el dueño ve costos, documentos y pagos.">
        <ul className="divide-y divide-linea">
          {(data ?? []).map((u) => (
            <li key={u.id} className="py-2">
              <form action={cambiarRol} className="flex flex-wrap items-center gap-2 text-sm">
                <input type="hidden" name="perfil" value={u.id} />
                <input name="nombre" defaultValue={u.nombre} className="campo max-w-56" aria-label="Nombre" />
                <select name="rol" defaultValue={u.rol} className="campo max-w-40" aria-label="Rol" disabled={u.id === s.usuarioId}>
                  <option value="owner">Dueño</option><option value="ventas">Ventas</option><option value="stock">Stock</option>
                </select>
                {u.id === s.usuarioId && <input type="hidden" name="rol" value="owner" />}
                <label className="flex items-center gap-1"><input type="checkbox" name="activo" defaultChecked={u.activo} disabled={u.id === s.usuarioId} /> Activo</label>
                {u.id === s.usuarioId && <input type="hidden" name="activo" value="on" />}
                <button className="boton-chico">Guardar</button>
                {u.id === s.usuarioId && <span className="text-gris">(vos)</span>}
              </form>
            </li>
          ))}
        </ul>
      </Seccion>
      <Seccion titulo="Agregar persona" ayuda="Se crea la cuenta con una contraseña temporal. Pasásela en persona; después puede cambiarla.">
        {!integraciones.supabaseServidor() ? <p className="aviso">Falta configurar SUPABASE_SERVICE_ROLE_KEY.</p> : (
          <form action={crearUsuario} className="grid gap-2 sm:grid-cols-5 sm:items-end">
            <div><label className="etiqueta" htmlFor="n">Nombre</label><input id="n" name="nombre" required minLength={2} className="campo" /></div>
            <div><label className="etiqueta" htmlFor="e">Email</label><input id="e" name="email" type="email" required className="campo" /></div>
            <div><label className="etiqueta" htmlFor="p">Contraseña temporal</label><input id="p" name="password" type="text" required minLength={10} autoComplete="new-password" className="campo" /></div>
            <div><label className="etiqueta" htmlFor="r">Rol</label><select id="r" name="rol" className="campo"><option value="ventas">Ventas</option><option value="stock">Stock</option><option value="owner">Dueño</option></select></div>
            <button className="boton">Crear</button>
          </form>
        )}
      </Seccion>
    </>
  );
}
