import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { z } from "zod";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { urlFoto } from "@/lib/supabase/storage";
import { formatearPrecio, calcularMargen } from "@/lib/dinero";
import { SITUACIONES_ORIGEN, TIPOS_DOCUMENTO_TEXTO } from "@/lib/estados";
import { Mensaje, Seccion } from "@/components/admin/Mensaje";
import { CamposProducto } from "@/components/admin/CamposProducto";
import {
  guardarProducto, cambiarPublicacion, eliminarProducto, cambiarPrecio, cambiarCosto, agregarTalles, ajustarStock,
  activarTalle, subirFotos, editarFoto, subirDocumento, revisarDocumento, borrarDocumento, cambiarSituacion,
} from "../../../acciones";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));

export default async function FichaProducto({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const s = (await sesionPanel())!;
  const owner = s.rol === "owner";
  const gestionaFotosYStock = s.rol === "owner" || s.rol === "stock";
  const sb = await clienteSesion();
  const { data: p } = await sb.from("products").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const { data: conf } = await sb.from("configuracion").select("exigir_origen_verificado").eq("id", 1).single();
  const exigeOrigen = conf?.exigir_origen_verificado !== false;

  const [cats, marcas, talles, variantes, fotos, precios, costos, docs, movimientos, auditoria] = await Promise.all([
    sb.from("categories").select("id, nombre").order("orden"),
    sb.from("brands").select("id, nombre").order("nombre"),
    sb.from("sizes").select("id, codigo, sistema, orden").order("orden"),
    sb.from("product_variants").select("id, size_id, stock_disponible, stock_reservado, activo, sizes(codigo, sistema, orden)").eq("product_id", id),
    sb.from("product_images").select("id, storage_path, alt_text, orden, es_principal").eq("product_id", id).order("es_principal", { ascending: false }).order("orden"),
    sb.from("product_prices").select("precio_venta_centavos, vigente_desde").eq("product_id", id).order("vigente_desde", { ascending: false }).limit(10),
    owner ? sb.from("product_costs").select("costo_centavos, vigente_desde").eq("product_id", id).order("vigente_desde", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    owner ? sb.from("product_documents").select("*").eq("product_id", id).order("subido_en", { ascending: false }) : Promise.resolve({ data: [] }),
    sb.from("stock_movements").select("tipo, delta_disponible, delta_reservado, motivo, creado_en, variant_id").in("variant_id", (await sb.from("product_variants").select("id").eq("product_id", id)).data?.map((v) => v.id) ?? ["00000000-0000-0000-0000-000000000000"]).order("creado_en", { ascending: false }).limit(20),
    owner ? sb.from("audit_log").select("accion, datos, creado_en, actor").eq("entidad_id", id).order("id", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
  ]);

  type Variante = { id: string; size_id: string; stock_disponible: number; stock_reservado: number; activo: boolean; sizes: { codigo: string; sistema: string; orden: number } };
  const vars = ((variantes.data ?? []) as unknown as Variante[]).sort((a, b) => a.sizes.orden - b.sizes.orden);
  const tallePorVariante = new Map(vars.map((v) => [v.id, v.sizes.codigo]));
  const tallesFaltantes = (talles.data ?? []).filter((t) => !vars.some((v) => v.size_id === t.id));
  const precio = precios.data?.[0]?.precio_venta_centavos as number | undefined;
  const costo = (costos.data?.[0] as { costo_centavos: number } | undefined)?.costo_centavos;
  const stockTotal = vars.filter((v) => v.activo).reduce((a, v) => a + v.stock_disponible, 0);
  const verificado = p.situacion_origen === "marca_verificada" || p.situacion_origen === "generico_legitimo";
  const publicable = verificado || (!exigeOrigen && p.situacion_origen === "pendiente");
  const lista = [
    { ok: publicable, texto: verificado ? "Origen verificado" : !exigeOrigen && publicable ? "Regla de origen apagada" : "Origen sin verificar", ancla: "#origen" },
    { ok: Boolean(precio), texto: precio ? "Tiene precio" : "Sin precio: dirá Consultar precio", ancla: "#precio" },
    { ok: (fotos.data ?? []).length > 0, texto: "Tiene fotos", ancla: "#fotos" },
    { ok: stockTotal > 0, texto: "Tiene stock", ancla: "#stock" },
  ];
  const volver = `/admin/productos/${id}`;
  type Doc = { id: string; tipo: string; nombre_original: string; subido_en: string; estado_revision: string; revisado_en: string | null; nota_revision: string | null; tamano_bytes: number; reemplaza_a: string | null };
  const documentos = (docs.data ?? []) as Doc[];
  type Compartido = { documento_id: string; product_documents: { id: string; product_id: string; tipo: string; nombre_original: string; estado_revision: string; products: { nombre: string } | null } | null };
  const [compartidosConEste, usosPropios] = owner
    ? await Promise.all([
        sb.from("documento_productos").select("documento_id, product_documents(id, product_id, tipo, nombre_original, estado_revision, products(nombre))").eq("product_id", id),
        documentos.length ? sb.from("documento_productos").select("documento_id").in("documento_id", documentos.map((d) => d.id)) : Promise.resolve({ data: [] }),
      ])
    : [{ data: [] }, { data: [] }];
  const papelesCompartidos = ((compartidosConEste.data ?? []) as unknown as Compartido[]).flatMap((c) => (c.product_documents ? [c.product_documents] : []));
  const usos = new Map<string, number>();
  for (const u of (usosPropios.data ?? []) as { documento_id: string }[]) usos.set(u.documento_id, (usos.get(u.documento_id) ?? 0) + 1);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/productos" className="text-sm underline">← Productos</Link>
          <h1 className="titulo mt-1">{p.nombre}</h1>
          <p className="text-sm text-gris">{p.archivado ? "Archivado" : p.activo ? "Publicado en la tienda" : "Oculto"} · Origen: {SITUACIONES_ORIGEN[p.situacion_origen]?.texto}</p>
        </div>
        {p.activo && <Link href={`/producto/${p.slug}`} target="_blank" className="boton-claro">Ver en la tienda</Link>}
      </div>
      <Mensaje sp={sp} />

      <Seccion titulo="Publicación" ayuda="Para publicarlo hace falta el origen verificado, salvo que apagues esa regla en Configuración. Sin precio se muestra con el botón Consultar precio por WhatsApp, y sin stock aparece como Sin stock.">
        <ul className="grid gap-2 sm:grid-cols-4">
          {lista.map((l) => (
            <li key={l.texto}><a href={l.ancla} className={`block border-l-4 px-3 py-2 text-sm ${l.ok ? "border-ok bg-green-50" : "border-alerta bg-red-50"}`}>{l.ok ? "✓" : "✗"} {l.texto}</a></li>
          ))}
        </ul>
        {owner && (
          <div className="flex flex-wrap gap-2">
            {!p.activo && !p.archivado && (
              <form action={cambiarPublicacion}><input type="hidden" name="id" value={id} /><input type="hidden" name="accion" value="publicar" /><button className="boton" disabled={!publicable}>Publicar</button></form>
            )}
            {p.activo && <form action={cambiarPublicacion}><input type="hidden" name="id" value={id} /><input type="hidden" name="accion" value="ocultar" /><button className="boton-claro">Ocultar de la tienda</button></form>}
            {!p.archivado && <form action={cambiarPublicacion}><input type="hidden" name="id" value={id} /><input type="hidden" name="accion" value="archivar" /><button className="boton-claro" data-confirmar="¿Archivar? Deja de verse en la tienda y conserva su historial.">Archivar</button></form>}
            {p.archivado && <form action={cambiarPublicacion}><input type="hidden" name="id" value={id} /><input type="hidden" name="accion" value="desarchivar" /><button className="boton-claro">Desarchivar</button></form>}
            <form action={eliminarProducto}><input type="hidden" name="id" value={id} /><button className="boton-claro border-alerta text-alerta" data-confirmar="¿Eliminar definitivamente? Solo se puede si nunca tuvo pedidos ni stock.">Eliminar</button></form>
          </div>
        )}
        {!publicable && <p className="text-sm text-gris">{p.situacion_origen === "rechazado" ? "Un producto con origen rechazado no se publica." : "Mientras el origen no esté verificado, la base de datos no permite publicarlo. La regla se puede apagar en Configuración."}</p>}
      </Seccion>

      <Seccion titulo="Datos">
        <form action={guardarProducto} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <CamposProducto categorias={cats.data ?? []} marcas={marcas.data ?? []} p={p} deshabilitado={!owner} />
          {owner && <button className="boton">Guardar datos</button>}
        </form>
      </Seccion>

      <Seccion id="precio" titulo="Precio de venta" ayuda="Escribilo en pesos, como lo dirías: 89.990 o 89.990,50. Queda el historial.">
        <p className="text-2xl font-black">{precio ? formatearPrecio(precio) : "Sin precio"}</p>
        {owner && (
          <form action={cambiarPrecio} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={id} />
            <label className="sr-only" htmlFor="precio">Nuevo precio</label>
            <input id="precio" name="precio" required inputMode="decimal" className="campo max-w-xs" placeholder="Nuevo precio" />
            <button className="boton">Cambiar precio</button>
          </form>
        )}
        {(precios.data ?? []).length > 1 && (
          <details className="text-sm"><summary className="cursor-pointer">Historial</summary>
            <ul className="mt-2 space-y-1">{(precios.data ?? []).map((x) => <li key={x.vigente_desde}>{fecha(x.vigente_desde)}: {formatearPrecio(x.precio_venta_centavos)}</li>)}</ul>
          </details>
        )}
      </Seccion>

      {owner && (
        <Seccion id="costo" titulo="Costo y margen (privado)" ayuda="Solo vos ves esto. Nunca aparece en la tienda.">
          <div className="grid gap-2 sm:grid-cols-3">
            <p><span className="text-sm text-gris">Costo</span><br /><b>{costo !== undefined ? formatearPrecio(costo) : "Sin cargar"}</b></p>
            {costo !== undefined && precio && (() => { const m = calcularMargen(precio, costo); return (
              <>
                <p><span className="text-sm text-gris">Margen</span><br /><b>{formatearPrecio(m.margenCentavos)}</b></p>
                <p><span className="text-sm text-gris">Margen %</span><br /><b>{m.porcentaje.toLocaleString("es-AR")} %</b></p>
              </>
            ); })()}
          </div>
          <form action={cambiarCosto} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={id} />
            <label className="sr-only" htmlFor="costo">Costo</label>
            <input id="costo" name="costo" required inputMode="decimal" className="campo max-w-xs" placeholder="Costo en pesos" />
            <button className="boton">Guardar costo</button>
          </form>
        </Seccion>
      )}

      <Seccion id="fotos" titulo="Fotos" ayuda="Fotos propias o con permiso de uso. JPG, PNG o WEBP de hasta 5 MB. La primera es la principal.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(fotos.data ?? []).map((f) => (
            <div key={f.id} className="space-y-2 border border-linea p-2">
              <div className="relative aspect-square bg-humo"><Image src={urlFoto(f.storage_path)!} alt={f.alt_text || p.nombre} fill sizes="200px" className="object-cover" /></div>
              {f.es_principal && <p className="text-xs font-bold uppercase">Principal</p>}
              {gestionaFotosYStock && (
                <>
                  <form action={editarFoto} className="space-y-1">
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="foto" value={f.id} />
                    <input name="alt" defaultValue={f.alt_text} maxLength={200} className="campo text-xs" placeholder="Descripción para accesibilidad" aria-label="Descripción de la foto" />
                    <input name="orden" type="number" defaultValue={f.orden} className="campo text-xs" aria-label="Orden" />
                    <button className="boton-chico w-full">Guardar</button>
                  </form>
                  <div className="flex gap-1">
                    {!f.es_principal && <form action={editarFoto}><input type="hidden" name="id" value={id} /><input type="hidden" name="foto" value={f.id} /><input type="hidden" name="accion" value="principal" /><button className="boton-chico">Principal</button></form>}
                    <form action={editarFoto}><input type="hidden" name="id" value={id} /><input type="hidden" name="foto" value={f.id} /><input type="hidden" name="accion" value="borrar" /><button className="boton-chico" data-confirmar="¿Borrar esta foto?">Borrar</button></form>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
        {gestionaFotosYStock && (
          <form action={subirFotos} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={id} />
            <div><label className="etiqueta" htmlFor="fotos-in">Agregar fotos</label><input id="fotos-in" name="fotos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" className="text-sm" /></div>
            <div><label className="etiqueta" htmlFor="alt">Descripción (opcional)</label><input id="alt" name="alt" maxLength={200} className="campo" placeholder="Ej.: vista lateral" /></div>
            <button className="boton">Subir</button>
          </form>
        )}
      </Seccion>

      <Seccion id="stock" titulo="Talles y stock" ayuda="Disponible: lo que se puede vender. Reservado: apartado por pedidos que esperan pago o confirmación.">
        {vars.length === 0 ? <p className="aviso">Todavía no hay talles.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-humo text-xs uppercase"><tr><th className="p-2 text-left">Talle</th><th className="p-2">Disponible</th><th className="p-2">Reservado</th><th className="p-2 text-left">Ajustar</th><th className="p-2">Activo</th></tr></thead>
              <tbody>
                {vars.map((v) => (
                  <tr key={v.id} className="border-t border-linea">
                    <td className="p-2 font-bold">{v.sizes.codigo} {v.sizes.sistema}</td>
                    <td className="p-2 text-center">{v.stock_disponible}</td>
                    <td className="p-2 text-center">{v.stock_reservado}</td>
                    <td className="p-2">
                      {gestionaFotosYStock ? (
                        <form action={ajustarStock} className="flex flex-wrap gap-1">
                          <input type="hidden" name="variante" value={v.id} /><input type="hidden" name="volver" value={volver} />
                          <select name="operacion" className="border border-linea px-1 text-sm" aria-label="Sumar o restar"><option value="sumar">Sumar</option><option value="restar">Restar</option></select>
                          <input name="delta" type="number" min={1} max={100000} required className="w-16 border border-linea px-1" aria-label="Cantidad" />
                          <input name="motivo" required minLength={3} className="w-36 border border-linea px-1" placeholder="Motivo" aria-label="Motivo" />
                          <button className="boton-chico">Aplicar</button>
                        </form>
                      ) : "—"}
                    </td>
                    <td className="p-2 text-center">
                      {gestionaFotosYStock ? (
                        <form action={activarTalle}><input type="hidden" name="variante" value={v.id} /><input type="hidden" name="volver" value={volver} /><input type="hidden" name="activo" value={String(!v.activo)} /><button className="boton-chico">{v.activo ? "Sí" : "No"}</button></form>
                      ) : v.activo ? "Sí" : "No"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {owner && tallesFaltantes.length > 0 && (
          <form action={agregarTalles} className="space-y-2">
            <input type="hidden" name="id" value={id} />
            <p className="etiqueta">Agregar talles</p>
            <div className="flex flex-wrap gap-2">{tallesFaltantes.map((t) => <label key={t.id} className="flex items-center gap-1 border border-linea px-2 py-1 text-sm"><input type="checkbox" name="talles" value={t.id} /> {t.codigo} {t.sistema}</label>)}</div>
            <button className="boton-claro">Agregar</button>
          </form>
        )}
        {(movimientos.data ?? []).length > 0 && (
          <details className="text-sm"><summary className="cursor-pointer">Últimos movimientos de stock</summary>
            <ul className="mt-2 space-y-1">{(movimientos.data ?? []).map((m, i) => (
              <li key={i}>{fecha(m.creado_en)} · talle {tallePorVariante.get(m.variant_id)} · {m.tipo} · disp. {m.delta_disponible > 0 ? "+" : ""}{m.delta_disponible} · res. {m.delta_reservado > 0 ? "+" : ""}{m.delta_reservado}{m.motivo ? ` · ${m.motivo}` : ""}</li>
            ))}</ul>
          </details>
        )}
      </Seccion>

      {owner && (
        <Seccion id="origen" titulo="Origen y autenticidad (privado)" ayuda="Paso 1: subí el documento. Paso 2: revisalo y aprobalo. Paso 3: cambiá la situación de origen con una nota. El sistema registra quién y cuándo, pero la responsabilidad de que el documento sea auténtico es del dueño.">
          <div className="aviso">
            <p><b>{SITUACIONES_ORIGEN[p.situacion_origen]?.texto}:</b> {SITUACIONES_ORIGEN[p.situacion_origen]?.explicacion}</p>
            <ul className="mt-2 list-disc pl-5">
              <li><b>Marca verificada</b>: el producto tiene marca y aprobaste una factura, certificado del importador o autorización de la marca.</li>
              <li><b>Genérico legítimo</b>: sin marca ni diseño de terceros y aprobaste una declaración de origen o comprobante de compra. Sacar un logo no convierte una réplica en genérico.</li>
            </ul>
          </div>
          {papelesCompartidos.length > 0 && (
            <div className="rounded-md border border-linea p-3 text-sm">
              <p className="font-semibold">Papeles por tanda que cubren esta zapatilla</p>
              <ul className="mt-1 space-y-1">
                {papelesCompartidos.map((d) => (
                  <li key={d.id}>{TIPOS_DOCUMENTO_TEXTO[d.tipo] ?? d.tipo}: {d.nombre_original} · {d.estado_revision === "aprobado" ? "Aprobado" : d.estado_revision === "rechazado" ? "Rechazado" : "Sin revisar"} · <Link href={`/admin/productos/${d.product_id}#origen`} className="underline">verlo en {d.products?.nombre ?? "la zapatilla principal"}</Link></li>
                ))}
              </ul>
            </div>
          )}
          {documentos.length === 0 ? <p className="text-sm">{papelesCompartidos.length ? "No tiene papeles propios." : "No hay documentos."}</p> : (
            <ul className="divide-y divide-linea border border-linea">
              {documentos.map((d) => (
                <li key={d.id} className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span><b>{TIPOS_DOCUMENTO_TEXTO[d.tipo]}</b> · {d.nombre_original} · {Math.ceil(d.tamano_bytes / 1024)} KB · subido {fecha(d.subido_en)}{usos.get(d.id) ? ` · también cubre ${usos.get(d.id)} zapatillas más` : ""}</span>
                    <a href={`/api/admin/documentos/${d.id}`} target="_blank" rel="noopener" className="underline">Abrir</a>
                  </div>
                  <p>Estado: <b>{d.estado_revision}</b>{d.revisado_en ? ` el ${fecha(d.revisado_en)}` : ""}{d.nota_revision ? ` · “${d.nota_revision}”` : ""}{d.reemplaza_a ? " · reemplaza a otro documento" : ""}</p>
                  {d.estado_revision === "pendiente" && (
                    <div className="flex flex-wrap gap-2">
                      <form action={revisarDocumento} className="flex flex-wrap gap-1">
                        <input type="hidden" name="id" value={id} /><input type="hidden" name="documento" value={d.id} />
                        <input name="nota" required minLength={3} className="border border-linea px-2" placeholder="Nota de la revisión" aria-label="Nota" />
                        <button name="resultado" value="aprobado" className="boton-chico">Aprobar</button>
                        <button name="resultado" value="rechazado" className="boton-chico">Rechazar</button>
                      </form>
                      <form action={borrarDocumento}><input type="hidden" name="id" value={id} /><input type="hidden" name="documento" value={d.id} /><button className="boton-chico" data-confirmar="¿Borrar este documento?">Borrar</button></form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form action={subirDocumento} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <input type="hidden" name="id" value={id} />
            <div><label className="etiqueta" htmlFor="tipo">Tipo</label>
              <select id="tipo" name="tipo" required className="campo">{Object.entries(TIPOS_DOCUMENTO_TEXTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="etiqueta" htmlFor="archivo">Archivo (PDF o imagen, hasta 10 MB)</label><input id="archivo" name="archivo" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="text-sm" /></div>
            <div><label className="etiqueta" htmlFor="reemplaza_a">Reemplaza a (opcional)</label>
              <select id="reemplaza_a" name="reemplaza_a" className="campo"><option value="">Ninguno</option>{documentos.map((d) => <option key={d.id} value={d.id}>{TIPOS_DOCUMENTO_TEXTO[d.tipo]} · {d.nombre_original}</option>)}</select></div>
            <button className="boton">Subir</button>
          </form>
          <form action={cambiarSituacion} className="grid gap-2 border-t border-linea pt-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
            <input type="hidden" name="id" value={id} />
            <div><label className="etiqueta" htmlFor="situacion">Nueva situación</label>
              <select id="situacion" name="situacion" className="campo">{Object.entries(SITUACIONES_ORIGEN).filter(([k]) => k !== p.situacion_origen).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}</select></div>
            <div><label className="etiqueta" htmlFor="nota-sit">Nota (obligatoria)</label><input id="nota-sit" name="nota" required minLength={5} className="campo" placeholder="Ej.: Factura 0001-123 del importador revisada" /></div>
            <button className="boton">Cambiar situación</button>
          </form>
        </Seccion>
      )}

      {owner && (auditoria.data ?? []).length > 0 && (
        <Seccion titulo="Historial">
          <ul className="space-y-1 text-sm">{(auditoria.data ?? []).map((a, i) => (
            <li key={i}>{fecha(a.creado_en)} · {a.accion.replaceAll("_", " ")}{(a.datos as { nota?: string })?.nota ? ` · “${(a.datos as { nota?: string }).nota}”` : ""}</li>
          ))}</ul>
        </Seccion>
      )}
    </>
  );
}
