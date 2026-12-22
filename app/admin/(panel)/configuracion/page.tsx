import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { Mensaje, Seccion } from "@/components/admin/Mensaje";
import { guardarConfiguracion, guardarMarca, guardarCategoria, borrarCatalogo, agregarTalle } from "../../acciones";
import { integraciones } from "@/lib/env";

export default async function Configuracion({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin");
  const sb = await clienteSesion();
  const [{ data: c }, marcas, categorias, talles] = await Promise.all([
    sb.from("configuracion").select("*").eq("id", 1).single(),
    sb.from("brands").select("id, nombre").order("nombre"),
    sb.from("categories").select("id, nombre, orden").order("orden"),
    sb.from("sizes").select("id, codigo, sistema").order("orden"),
  ]);
  if (!c) return <p className="aviso-error">No se pudo leer la configuración.</p>;
  return (
    <>
      <h1 className="titulo">Configuración</h1>
      <Mensaje sp={sp} />
      <form action={guardarConfiguracion} className="space-y-6">
        <Seccion titulo="Tienda y WhatsApp">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="etiqueta" htmlFor="nombre_tienda">Nombre de la tienda</label><input id="nombre_tienda" name="nombre_tienda" defaultValue={c.nombre_tienda} className="campo" /></div>
            <div><label className="etiqueta" htmlFor="whatsapp_numero">WhatsApp de ventas (con código de país, sin espacios)</label><input id="whatsapp_numero" name="whatsapp_numero" defaultValue={c.whatsapp_numero ?? ""} inputMode="numeric" placeholder="5491112345678" className="campo" /></div>
            <div className="sm:col-span-2"><label className="etiqueta" htmlFor="texto_envios">Texto sobre envíos (se muestra al finalizar la compra)</label><input id="texto_envios" name="texto_envios" defaultValue={c.texto_envios} className="campo" /></div>
          </div>
        </Seccion>
        <Seccion titulo="Reservas y pagos" ayuda="Valores propuestos en el documento (30 minutos y 24 horas). Siguen pendientes de confirmación del cliente.">
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="etiqueta" htmlFor="reserva_web_minutos">Reserva al pagar en línea (minutos)</label><input id="reserva_web_minutos" name="reserva_web_minutos" type="number" min={5} max={1440} defaultValue={c.reserva_web_minutos} className="campo" /></div>
            <div><label className="etiqueta" htmlFor="reserva_whatsapp_horas">Reserva por WhatsApp (horas)</label><input id="reserva_whatsapp_horas" name="reserva_whatsapp_horas" type="number" min={1} max={168} defaultValue={c.reserva_whatsapp_horas} className="campo" /></div>
            <div><label className="etiqueta" htmlFor="verificacion_pago_minutos">Vigencia de la verificación de un pago tardío (minutos)</label><input id="verificacion_pago_minutos" name="verificacion_pago_minutos" type="number" min={1} max={60} defaultValue={c.verificacion_pago_minutos} className="campo" /></div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="compra_web_habilitada" defaultChecked={c.compra_web_habilitada} disabled={!integraciones.mercadoPago()} className="mt-1 h-4 w-4" />
            <span><b>Pago en línea con Mercado Pago habilitado.</b> Encendelo solo después de probar todo el flujo con credenciales de prueba (pago aprobado, rechazado, vencido y tardío).{!integraciones.mercadoPago() && " Mercado Pago todavía no está conectado."}</span>
          </label>
          {!integraciones.mercadoPago() && c.compra_web_habilitada && <input type="hidden" name="compra_web_habilitada" value="on" />}
        </Seccion>
        <Seccion titulo="Publicación" ayuda="Con la regla prendida, cada zapatilla necesita un papel de origen aprobado antes de publicarse. Con la regla apagada se publican directo desde el panel.">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="exigir_origen_verificado" defaultChecked={c.exigir_origen_verificado} className="mt-1 h-4 w-4" />
            <span><b>Pedir papel de origen para publicar.</b> Si la apagás, las zapatillas que ya publicaste sin papel se ocultan solas cuando la vuelvas a prender.</span>
          </label>
        </Seccion>
        <Seccion titulo="Textos legales" ayuda="Los escribe el cliente o su abogado. Se muestran en el pie de la tienda.">
          {(["texto_privacidad", "texto_terminos", "texto_garantia"] as const).map((k) => (
            <div key={k}><label className="etiqueta" htmlFor={k}>{k === "texto_privacidad" ? "Política de privacidad" : k === "texto_terminos" ? "Términos y condiciones" : "Garantía y devoluciones"}</label>
              <textarea id={k} name={k} rows={5} defaultValue={c[k] ?? ""} className="campo" /></div>
          ))}
        </Seccion>
        <button className="boton">Guardar configuración</button>
      </form>

      <Seccion id="marcas" titulo="Marcas" ayuda="Solo marcas que el cliente puede vender con documentación.">
        <ul className="space-y-2">{(marcas.data ?? []).map((m) => (
          <li key={m.id} className="flex flex-wrap gap-2">
            <form action={guardarMarca} className="flex gap-1"><input type="hidden" name="marca" value={m.id} /><input name="nombre" defaultValue={m.nombre} className="campo max-w-56" aria-label="Nombre de la marca" /><button className="boton-chico">Guardar</button></form>
            <form action={borrarCatalogo}><input type="hidden" name="tabla" value="brands" /><input type="hidden" name="registro" value={m.id} /><button className="boton-chico" data-confirmar="¿Borrar la marca?">Borrar</button></form>
          </li>
        ))}</ul>
        <form action={guardarMarca} className="flex gap-1"><input name="nombre" required minLength={2} placeholder="Nueva marca" className="campo max-w-56" aria-label="Nueva marca" /><button className="boton-chico">Agregar</button></form>
      </Seccion>

      <Seccion id="categorias" titulo="Estilos (categorías)">
        <ul className="space-y-2">{(categorias.data ?? []).map((cat) => (
          <li key={cat.id} className="flex flex-wrap gap-2">
            <form action={guardarCategoria} className="flex gap-1"><input type="hidden" name="categoria" value={cat.id} /><input name="nombre" defaultValue={cat.nombre} className="campo max-w-56" aria-label="Nombre" /><input name="orden" type="number" defaultValue={cat.orden} className="campo w-20" aria-label="Orden" /><button className="boton-chico">Guardar</button></form>
            <form action={borrarCatalogo}><input type="hidden" name="tabla" value="categories" /><input type="hidden" name="registro" value={cat.id} /><button className="boton-chico" data-confirmar="¿Borrar la categoría?">Borrar</button></form>
          </li>
        ))}</ul>
        <form action={guardarCategoria} className="flex gap-1"><input name="nombre" required minLength={2} placeholder="Nuevo estilo" className="campo max-w-56" aria-label="Nuevo estilo" /><input name="orden" type="number" defaultValue={99} className="campo w-20" aria-label="Orden" /><button className="boton-chico">Agregar</button></form>
      </Seccion>

      <Seccion id="talles" titulo="Talles disponibles">
        <p className="text-sm">{(talles.data ?? []).map((t) => `${t.codigo} ${t.sistema}`).join(" · ")}</p>
        <form action={agregarTalle} className="flex gap-1"><input name="codigo" required placeholder="Ej.: 47 o 40,5" className="campo max-w-32" aria-label="Talle" /><select name="sistema" className="campo max-w-24" aria-label="Sistema"><option>AR</option><option>EU</option><option>US</option></select><button className="boton-chico">Agregar</button></form>
      </Seccion>
    </>
  );
}
