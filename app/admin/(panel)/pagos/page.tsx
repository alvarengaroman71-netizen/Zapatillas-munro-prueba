import Link from "next/link";
import { redirect } from "next/navigation";
import { clienteSesion, sesionPanel } from "@/lib/supabase/servidor";
import { formatearPrecio } from "@/lib/dinero";
import { ESTADOS_PAGO } from "@/lib/estados";
import { Mensaje, Seccion } from "@/components/admin/Mensaje";
import { reactivarPedido, registrarReembolso, resolverCaso } from "../../acciones";
import { integraciones } from "@/lib/env";

const fecha = (s: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(s));
const ANOMALIAS: Record<string, string> = {
  monto_distinto: "El monto pagado no coincide con el total del pedido",
  referencia_desconocida: "Pago que no corresponde a ningún pedido",
  pago_duplicado: "Segundo pago aprobado para el mismo pedido",
  estado_inconsistente: "El estado del pago no coincide con el del pedido",
};

type Pago = {
  id: string; referencia_externa: string; estado: string; monto_centavos: number; creado_en: string; mp_fecha_actualizacion: string | null;
  es_tardio: boolean; resolucion_tardia: string; anomalia: string; anomalia_nota: string | null;
  orders: { id: string; codigo_publico: string; total_centavos: number; expira_en: string; estado: string } | null;
};

/** Pagos para revisar (Parte 1, 9.4.5): pagos tardíos, anomalías, última conciliación y avisos con error. */
export default async function Pagos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = (await sesionPanel())!;
  if (s.rol !== "owner") redirect("/admin");
  const sb = await clienteSesion();
  const sel = "id, referencia_externa, estado, monto_centavos, creado_en, mp_fecha_actualizacion, es_tardio, resolucion_tardia, anomalia, anomalia_nota, orders(id, codigo_publico, total_centavos, expira_en, estado)";
  const [tardios, anomalias, conc, avisos, intentos] = await Promise.all([
    sb.from("payments").select(sel).eq("es_tardio", true).eq("resolucion_tardia", "pendiente").order("creado_en"),
    sb.from("payments").select(sel).neq("anomalia", "ninguna").is("anomalia_resuelta_en", null).order("creado_en"),
    sb.from("mp_conciliaciones").select("tipo, finalizada_en, resultado, pagos_revisados, diferencias").order("finalizada_en", { ascending: false }).limit(5),
    sb.from("mp_notificaciones").select("id, mp_payment_id, intentos, error_resumen, recibida_en").eq("estado_proceso", "error").order("recibida_en", { ascending: false }).limit(20),
    sb.from("audit_log").select("entidad_id, datos, creado_en").eq("accion", "reactivacion_intentada").order("id", { ascending: false }).limit(50),
  ]);
  const ultimoIntento = new Map<string, { resultado: string; faltantes?: { talle: string; producto: string }[] }>();
  for (const a of intentos.data ?? []) if (!ultimoIntento.has(a.entidad_id)) ultimoIntento.set(a.entidad_id, a.datos as never);
  const errores = (conc.data ?? []).filter((c) => c.resultado === "error").length;

  return (
    <>
      <h1 className="titulo">Pagos para revisar</h1>
      <Mensaje sp={sp} />
      {!integraciones.mercadoPago() && <p className="aviso">Mercado Pago todavía no está conectado. Esta pantalla se usa cuando el pago en línea esté funcionando.</p>}
      {errores >= 3 && <p className="aviso-error">La conciliación con Mercado Pago falló varias veces seguidas. Revisá las credenciales y el estado de Mercado Pago.</p>}

      <Seccion titulo="Pagos que llegaron tarde" ayuda="El cliente pagó después de que venció su reserva. Podés reactivar el pedido (si hay stock) o devolver el dinero desde Mercado Pago y registrarlo acá. Antes de reactivar, el sistema vuelve a consultar el pago en Mercado Pago.">
        {(tardios.data ?? []).length === 0 ? <p className="text-sm">No hay pagos tardíos.</p> : (
          <ul className="space-y-3">
            {((tardios.data ?? []) as unknown as Pago[]).map((p) => {
              const intento = p.orders ? ultimoIntento.get(p.orders.id) : undefined;
              const demora = p.orders ? Math.round((new Date(p.creado_en).getTime() - new Date(p.orders.expira_en).getTime()) / 60000) : 0;
              return (
                <li key={p.id} className="space-y-2 border border-linea bg-papel p-3 text-sm">
                  <p><b>{p.orders && <Link href={`/admin/pedidos/${p.orders.id}`} className="underline">{p.orders.codigo_publico}</Link>}</b> · operación {p.referencia_externa} · {formatearPrecio(p.monto_centavos)} · aprobado {p.mp_fecha_actualizacion ? fecha(p.mp_fecha_actualizacion) : "—"} · {demora > 0 ? `${demora} min después del vencimiento` : "después de la liberación"}</p>
                  {intento && intento.resultado !== "reactivado" && (
                    <p className="text-alerta">Último intento: {intento.resultado === "sin_stock" ? `sin stock (${(intento.faltantes ?? []).map((f) => `${f.producto} talle ${f.talle}`).join(", ")})` : intento.resultado}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {p.orders && <form action={reactivarPedido}><input type="hidden" name="pedido" value={p.orders.id} /><button className="boton-chico" data-confirmar="¿Reactivar? Se reserva y descuenta el stock si hay.">Verificar y reactivar</button></form>}
                    {p.orders && (
                      <form action={registrarReembolso} className="flex gap-1"><input type="hidden" name="pedido" value={p.orders.id} />
                        <input name="referencia" required pattern="[0-9A-Za-z_\-]{3,64}" placeholder="N.º de operación del reembolso" className="border border-linea px-2" aria-label="Número de operación del reembolso" />
                        <button className="boton-chico" data-confirmar="¿Ya hiciste el reembolso en Mercado Pago? El pedido se cancela.">Registrar reembolso</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Seccion>

      <Seccion titulo="Anomalías" ayuda="Casos que no se pueden resolver solos. El sistema no reembolsa: si corresponde, devolvé el dinero en Mercado Pago y anotá la operación.">
        {(anomalias.data ?? []).length === 0 ? <p className="text-sm">No hay anomalías abiertas.</p> : (
          <ul className="space-y-3">
            {((anomalias.data ?? []) as unknown as Pago[]).map((p) => (
              <li key={p.id} className="space-y-2 border border-linea bg-papel p-3 text-sm">
                <p><b>{ANOMALIAS[p.anomalia] ?? p.anomalia}</b> · operación {p.referencia_externa} · {ESTADOS_PAGO[p.estado]} · {formatearPrecio(p.monto_centavos)}{p.orders ? <> · pedido <Link href={`/admin/pedidos/${p.orders.id}`} className="underline">{p.orders.codigo_publico}</Link> ({formatearPrecio(p.orders.total_centavos)})</> : ""}</p>
                {p.anomalia_nota && <p className="text-gris">{p.anomalia_nota}</p>}
                <form action={resolverCaso} className="flex flex-wrap gap-1"><input type="hidden" name="pago" value={p.id} />
                  <input name="nota" required minLength={5} placeholder="Qué hiciste" className="border border-linea px-2" aria-label="Nota" />
                  <input name="referencia" pattern="[0-9A-Za-z_\-]{3,64}" placeholder="N.º de reembolso (si hubo)" className="border border-linea px-2" aria-label="Número de reembolso" />
                  <button className="boton-chico">Marcar resuelto</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Seccion>

      <Seccion titulo="Conciliación con Mercado Pago" ayuda="Una tarea automática compara los pagos del sistema con los de Mercado Pago cada 15 minutos y una vez por día.">
        {(conc.data ?? []).length === 0 ? <p className="text-sm">Todavía no se ejecutó.</p> : (
          <ul className="space-y-1 text-sm">{(conc.data ?? []).map((c, i) => (
            <li key={i}>{fecha(c.finalizada_en)} · {c.tipo} · {c.resultado === "ok" ? "sin diferencias" : c.resultado === "error" ? "con error" : `${(c.diferencias as unknown[]).length} diferencias`} · {c.pagos_revisados} pagos revisados</li>
          ))}</ul>
        )}
        {(avisos.data ?? []).length > 0 && (
          <div className="text-sm"><p className="font-semibold">Avisos de Mercado Pago con error (se reintentan solos hasta 5 veces):</p>
            <ul>{(avisos.data ?? []).map((a) => <li key={a.id}>{fecha(a.recibida_en)} · operación {a.mp_payment_id} · {a.intentos} intentos · {a.error_resumen}</li>)}</ul>
          </div>
        )}
      </Seccion>
    </>
  );
}
