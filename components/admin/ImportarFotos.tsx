"use client";

import { useState } from "react";
import Link from "next/link";
import { importarFoto, terminarImportacion, type ResultadoImportacion } from "@/app/admin/acciones";

type Opcion = { id: string; nombre: string };
type Fila = { archivo: string; resultado?: ResultadoImportacion };

/** Sube muchas fotos de una carpeta: crea un borrador por foto, de a una por vez, mostrando el avance. */
export function ImportarFotos({ secciones, marcas }: { secciones: Opcion[]; marcas: Opcion[] }) {
  const [seccion, setSeccion] = useState("");
  const [marca, setMarca] = useState("");
  const [base, setBase] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [trabajando, setTrabajando] = useState(false);

  const nombreSeccion = secciones.find((s) => s.id === seccion)?.nombre ?? "";
  const nombreMarca = marcas.find((m) => m.id === marca)?.nombre ?? "";
  const nombreBase = base.trim() || nombreMarca || nombreSeccion || "Zapatilla";

  async function importar() {
    if (!seccion || !archivos.length) return;
    setTrabajando(true);
    const lista: Fila[] = archivos.map((a) => ({ archivo: a.name }));
    setFilas([...lista]);
    for (let i = 0; i < archivos.length; i++) {
      const f = new FormData();
      f.set("category_id", seccion);
      if (marca) f.set("brand_id", marca);
      f.set("base", nombreBase);
      f.set("numero", String(i + 1));
      f.set("foto", archivos[i]);
      let r: ResultadoImportacion;
      try { r = await importarFoto(f); } catch { r = { ok: false, error: "Se cortó la conexión. Probá de nuevo con esta foto." }; }
      lista[i] = { ...lista[i], resultado: r };
      setFilas([...lista]);
    }
    await terminarImportacion();
    setTrabajando(false);
    setArchivos([]);
  }

  const listas = filas.filter((f) => f.resultado?.ok).length;
  const fallidas = filas.filter((f) => f.resultado && !f.resultado.ok).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 border border-linea bg-papel p-4 sm:grid-cols-3">
        <div>
          <label className="etiqueta" htmlFor="seccion">1. Sección</label>
          <select id="seccion" className="campo" value={seccion} onChange={(e) => setSeccion(e.target.value)} disabled={trabajando}>
            <option value="">Elegí una</option>
            {secciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="marca">2. Marca (si es una sola)</label>
          <select id="marca" className="campo" value={marca} onChange={(e) => setMarca(e.target.value)} disabled={trabajando}>
            <option value="">Varias o ninguna</option>
            {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="base">3. Nombre de base</label>
          <input id="base" className="campo" value={base} onChange={(e) => setBase(e.target.value)} placeholder={nombreBase} disabled={trabajando} />
        </div>
        <div className="sm:col-span-3">
          <label className="etiqueta" htmlFor="fotos">4. Fotos de la carpeta (podés elegir todas juntas)</label>
          <input id="fotos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" disabled={trabajando}
            onChange={(e) => setArchivos(Array.from(e.target.files ?? []))} />
          {archivos.length > 0 && <p className="mt-2 text-sm">Se van a crear <b>{archivos.length}</b> borradores: «{nombreBase} 1», «{nombreBase} 2»…</p>}
        </div>
        <div className="sm:col-span-3">
          <button type="button" className="boton" onClick={importar} disabled={trabajando || !seccion || !archivos.length}>
            {trabajando ? `Subiendo ${listas + fallidas + 1} de ${filas.length}…` : "Importar fotos"}
          </button>
        </div>
      </div>

      {filas.length > 0 && (
        <div className="space-y-2 border border-linea bg-papel p-4" aria-live="polite">
          <p className="font-bold">{listas} listas{fallidas ? ` · ${fallidas} con error` : ""}{trabajando ? "" : " · terminado"}</p>
          <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
            {filas.map((f, i) => (
              <li key={i}>
                {!f.resultado ? "⏳" : f.resultado.ok ? "✅" : "⚠️"} {f.archivo}
                {f.resultado?.ok && <> → <Link className="underline" href={`/admin/productos/${f.resultado.id}`} target="_blank">{f.resultado.nombre}</Link></>}
                {f.resultado && !f.resultado.ok && <> → {f.resultado.error}</>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
