type Opcion = { nombre: string; slug: string };
type Listas = { categorias: Opcion[]; marcas: Opcion[]; talles: { codigo: string; sistema: string }[] };
type Valores = { q?: string; categoria?: string; marca?: string; talle?: string; min?: string; max?: string; orden?: string };

/** Formulario de filtros del catálogo. Se dibuja dos veces (celular y compu), por eso cada copia lleva su prefijo de ids. */
export function FormularioFiltros({ id, listas, v }: { id: string; listas: Listas; v: Valores }) {
  const i = (n: string) => `${id}-${n}`;
  return (
    <form action="/catalogo" className="space-y-4" aria-label="Filtros">
      <div>
        <label className="etiqueta" htmlFor={i("q")}>Buscar</label>
        <input id={i("q")} name="q" type="search" defaultValue={v.q} className="campo" placeholder="Modelo, marca o color" />
      </div>
      <div>
        <label className="etiqueta" htmlFor={i("categoria")}>Sección</label>
        <select id={i("categoria")} name="categoria" defaultValue={v.categoria ?? ""} className="campo">
          <option value="">Todas</option>
          {listas.categorias.map((c) => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
        </select>
      </div>
      {listas.marcas.length > 0 && (
        <div>
          <label className="etiqueta" htmlFor={i("marca")}>Marca</label>
          <select id={i("marca")} name="marca" defaultValue={v.marca ?? ""} className="campo">
            <option value="">Todas</option>
            {listas.marcas.map((m) => <option key={m.slug} value={m.slug}>{m.nombre}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="etiqueta" htmlFor={i("talle")}>Talle con stock</label>
        <select id={i("talle")} name="talle" defaultValue={v.talle ?? ""} className="campo">
          <option value="">Cualquiera</option>
          {listas.talles.map((t) => <option key={`${t.sistema}-${t.codigo}`} value={t.codigo}>{t.codigo} {t.sistema}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="etiqueta" htmlFor={i("min")}>Desde $</label>
          <input id={i("min")} name="min" inputMode="numeric" defaultValue={v.min} className="campo" />
        </div>
        <div>
          <label className="etiqueta" htmlFor={i("max")}>Hasta $</label>
          <input id={i("max")} name="max" inputMode="numeric" defaultValue={v.max} className="campo" />
        </div>
      </div>
      <div>
        <label className="etiqueta" htmlFor={i("orden")}>Ordenar</label>
        <select id={i("orden")} name="orden" defaultValue={v.orden ?? ""} className="campo">
          <option value="">Destacadas primero</option>
          <option value="nuevos">Más nuevas</option>
          <option value="precio_asc">Menor precio</option>
          <option value="precio_desc">Mayor precio</option>
        </select>
      </div>
      <button className="boton w-full">Ver resultados</button>
    </form>
  );
}
