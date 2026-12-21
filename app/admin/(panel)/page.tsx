import Link from "next/link";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { integraciones } from "@/lib/env";

export default async function InicioPanel() {
  const s = (await sesionPanel())!;
  const sb = await clienteSesion();
  const [whats, revision, pendientesOrigen, conf] = await Promise.all([
    sb.from("orders").select("id", { count: "exact", head: true }).eq("estado", "pendiente_confirmacion"),
    s.rol === "owner" ? sb.from("orders").select("id", { count: "exact", head: true }).eq("estado", "requiere_revision") : Promise.resolve({ count: 0 }),
    sb.from("products").select("id", { count: "exact", head: true }).eq("situacion_origen", "pendiente").eq("archivado", false),
    sb.from("configuracion").select("whatsapp_numero, compra_web_habilitada").eq("id", 1).single(),
  ]);
  const tarjetas = [
    { n: whats.count ?? 0, texto: "pedidos por WhatsApp para confirmar", href: "/admin/pedidos?estado=pendiente_confirmacion" },
    ...(s.rol === "owner" ? [{ n: revision.count ?? 0, texto: "pagos para revisar", href: "/admin/pagos" }] : []),
    { n: pendientesOrigen.count ?? 0, texto: "productos sin origen verificado", href: "/admin/productos?situacion=pendiente" },
  ];
  const pendientes = [
    !conf.data?.whatsapp_numero && "Cargá el número de WhatsApp de ventas en Configuración.",
    !integraciones.mercadoPago() && "Mercado Pago no está conectado: falta MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET (ver la guía).",
    integraciones.mercadoPago() && !conf.data?.compra_web_habilitada && "El pago en línea está apagado. Encendelo en Configuración cuando termines de probarlo.",
    !integraciones.jobs() && "Falta CRON_SECRET para las tareas automáticas (ver la guía).",
  ].filter(Boolean) as string[];

  return (
    <>
      <h1 className="titulo">Hola, {s.nombre}</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        {tarjetas.map((t) => (
          <Link key={t.href} href={t.href} className="tarjeta block hover:border-tinta">
            <p className="text-4xl font-black">{t.n}</p>
            <p className="text-sm">{t.texto}</p>
          </Link>
        ))}
      </div>
      {s.rol === "owner" && pendientes.length > 0 && (
        <section className="tarjeta space-y-2">
          <h2 className="subtitulo">Para terminar de configurar</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">{pendientes.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      )}
      <section className="tarjeta space-y-2">
        <h2 className="subtitulo">Cargar una zapatilla, paso a paso</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Productos → <b>Nuevo producto</b>: nombre, estilo, precio y talles.</li>
          <li>En la ficha: subí las <b>fotos</b> y cargá el <b>stock</b> de cada talle.</li>
          <li>En <b>Origen</b>: subí la factura o la declaración de origen, aprobala y cambiá la situación.</li>
          <li>Tocá <b>Publicar</b>. Listo: aparece en la tienda.</li>
        </ol>
        {s.rol !== "stock" && <Link href="/admin/productos/nuevo" className="boton mt-2">Nuevo producto</Link>}
      </section>
    </>
  );
}
