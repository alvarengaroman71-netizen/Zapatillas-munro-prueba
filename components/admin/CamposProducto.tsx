type Opcion = { id: string; nombre: string };
type Producto = { nombre: string; slug: string; category_id: string; brand_id: string | null; modelo: string | null; colorway: string | null; descripcion: string; destacado: boolean };

export function CamposProducto({ categorias, marcas, p, deshabilitado = false }: { categorias: Opcion[]; marcas: Opcion[]; p?: Producto; deshabilitado?: boolean }) {
  return (
    <fieldset disabled={deshabilitado} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor="nombre">Nombre de la zapatilla</label>
        <input id="nombre" name="nombre" required minLength={2} maxLength={120} defaultValue={p?.nombre} className="campo" placeholder="Ej.: Urbana Clásica Negra" />
      </div>
      <div>
        <label className="etiqueta" htmlFor="category_id">Estilo (categoría)</label>
        <select id="category_id" name="category_id" required defaultValue={p?.category_id ?? ""} className="campo">
          <option value="" disabled>Elegí uno</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </div>
      <div>
        <label className="etiqueta" htmlFor="brand_id">Marca</label>
        <select id="brand_id" name="brand_id" defaultValue={p?.brand_id ?? ""} className="campo">
          <option value="">Sin marca (genérico)</option>
          {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
        <p className="mt-1 text-xs text-gris">Las marcas se agregan en Configuración. Un producto de marca necesita factura o autorización.</p>
      </div>
      <div>
        <label className="etiqueta" htmlFor="modelo">Modelo (opcional)</label>
        <input id="modelo" name="modelo" maxLength={120} defaultValue={p?.modelo ?? ""} className="campo" />
      </div>
      <div>
        <label className="etiqueta" htmlFor="colorway">Color (opcional)</label>
        <input id="colorway" name="colorway" maxLength={120} defaultValue={p?.colorway ?? ""} className="campo" placeholder="Ej.: Negro / Blanco" />
      </div>
      <div className="sm:col-span-2">
        <label className="etiqueta" htmlFor="descripcion">Descripción</label>
        <textarea id="descripcion" name="descripcion" rows={4} maxLength={5000} defaultValue={p?.descripcion} className="campo" />
      </div>
      <div>
        <label className="etiqueta" htmlFor="slug">Dirección web (opcional)</label>
        <input id="slug" name="slug" defaultValue={p?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" className="campo" placeholder="Se arma sola con el nombre" />
      </div>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" name="destacado" defaultChecked={p?.destacado} className="h-4 w-4" /> Mostrar en destacados del inicio
      </label>
    </fieldset>
  );
}
