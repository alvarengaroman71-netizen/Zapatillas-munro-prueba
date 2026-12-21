-- Zapatillas Munro · Migración 7: permisos, RLS y propietario de las funciones (Parte 1, 7.2 y 8)

-- ---------------------------------------------------------------------------
-- 1. Permisos de tabla: se parte de cero y se concede lo mínimo.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from public;
revoke all on all tables in schema public from anon, authenticated;
-- La clave de servicio lee, pero no escribe tablas directamente: escribe solo con las funciones del catálogo.
revoke insert, update, delete, truncate on all tables in schema public from service_role;
grant select on all tables in schema public to service_role;
-- Las tablas nuevas tampoco heredan privilegios amplios.
alter default privileges in schema public revoke all on tables from public;
do $$ begin
  execute 'alter default privileges in schema public revoke all on tables from anon, authenticated';
  execute 'alter default privileges in schema public revoke insert, update, delete, truncate on tables from service_role';
exception when undefined_object then null; end $$;

-- Rol propietario de las funciones: accede solo con sus propias políticas (no tiene BYPASSRLS).
grant select, insert, update, delete on all tables in schema public to zm_privilegiado;
revoke update, delete, truncate on public.audit_log, public.stock_movements, public.payment_events, public.mp_conciliaciones from zm_privilegiado;
revoke truncate on all tables in schema public from zm_privilegiado;

-- Lectura pública (catálogo) y configuración.
grant select on public.configuracion, public.brands, public.categories, public.sizes,
  public.products, public.product_images, public.product_variants, public.product_prices to anon, authenticated;

-- Panel (authenticated). Las filas visibles las decide RLS.
grant select on public.profiles, public.product_documents, public.product_costs, public.orders, public.order_items,
  public.reservas, public.payments, public.payment_events, public.mp_notificaciones, public.mp_conciliaciones,
  public.stock_movements, public.audit_log to authenticated;

grant update (nombre_tienda, whatsapp_numero, reserva_web_minutos, reserva_whatsapp_horas, verificacion_pago_minutos,
              compra_web_habilitada, texto_envios, texto_privacidad, texto_terminos, texto_garantia)
  on public.configuracion to authenticated;
grant insert, update (nombre, slug), delete on public.brands to authenticated;
grant insert, update (nombre, slug, orden), delete on public.categories to authenticated;
grant insert on public.sizes to authenticated;

-- Mecanismo 6: situacion_origen no figura en los permisos por columna.
grant insert (brand_id, category_id, nombre, slug, modelo, colorway, descripcion, destacado) on public.products to authenticated;
grant update (brand_id, category_id, nombre, slug, modelo, colorway, descripcion, activo, archivado, destacado)
  on public.products to authenticated;
grant delete on public.products to authenticated;

grant insert (product_id, tipo, nombre_original, mime_type, tamano_bytes, hash_sha256, storage_path_privado, reemplaza_a)
  on public.product_documents to authenticated;
grant delete on public.product_documents to authenticated;

grant insert (product_id, storage_path, alt_text, orden, es_principal) on public.product_images to authenticated;
grant update (alt_text, orden, es_principal) on public.product_images to authenticated;
grant delete on public.product_images to authenticated;

-- El navegador nunca escribe stock_* (8.1): solo sku y activo.
grant insert (product_id, size_id, sku, activo) on public.product_variants to authenticated;
grant update (sku, activo) on public.product_variants to authenticated;
grant delete on public.product_variants to authenticated;

-- ---------------------------------------------------------------------------
-- 2. RLS en todas las tablas
-- ---------------------------------------------------------------------------
alter table public.configuracion enable row level security;
alter table public.profiles enable row level security;
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_documents enable row level security;
alter table public.product_prices enable row level security;
alter table public.product_costs enable row level security;
alter table public.product_images enable row level security;
alter table public.sizes enable row level security;
alter table public.product_variants enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.reservas enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.mp_notificaciones enable row level security;
alter table public.mp_conciliaciones enable row level security;
alter table public.stock_movements enable row level security;
alter table public.audit_log enable row level security;

-- Acceso del rol propietario de las funciones privilegiadas (8.7.3).
do $$
declare t text;
begin
  foreach t in array array['configuracion','profiles','brands','categories','products','product_documents',
    'product_prices','product_costs','product_images','sizes','product_variants','orders','order_items','reservas',
    'payments','payment_events','mp_notificaciones','mp_conciliaciones','stock_movements','audit_log']
  loop
    execute format('create policy zm_privilegiado_acceso on public.%I for all to zm_privilegiado using (true) with check (true)', t);
  end loop;
end $$;

-- configuracion: lectura pública; edición del owner.
create policy configuracion_lectura on public.configuracion for select to anon, authenticated using (true);
create policy configuracion_owner on public.configuracion for update to authenticated
  using (public.es_owner_activo()) with check (public.es_owner_activo());

-- profiles: cada uno ve el suyo; el owner ve todos. Sin escritura directa.
create policy profiles_lectura on public.profiles for select to authenticated
  using (id = auth.uid() or public.es_owner_activo());

-- Marcas, categorías y talles: lectura pública; escritura del owner.
create policy brands_lectura on public.brands for select to anon, authenticated using (true);
create policy brands_owner_insert on public.brands for insert to authenticated with check (public.es_owner_activo());
create policy brands_owner_update on public.brands for update to authenticated using (public.es_owner_activo()) with check (public.es_owner_activo());
create policy brands_owner_delete on public.brands for delete to authenticated using (public.es_owner_activo());
create policy categories_lectura on public.categories for select to anon, authenticated using (true);
create policy categories_owner_insert on public.categories for insert to authenticated with check (public.es_owner_activo());
create policy categories_owner_update on public.categories for update to authenticated using (public.es_owner_activo()) with check (public.es_owner_activo());
create policy categories_owner_delete on public.categories for delete to authenticated using (public.es_owner_activo());
create policy sizes_lectura on public.sizes for select to anon, authenticated using (true);
create policy sizes_owner_insert on public.sizes for insert to authenticated with check (public.es_owner_activo());

-- Mecanismo 9: productos públicos solo activos, sin archivar y publicables.
create policy products_publicos on public.products for select to anon, authenticated
  using (activo and not archivado and situacion_origen in ('marca_verificada', 'generico_legitimo'));
create policy products_panel_lectura on public.products for select to authenticated
  using (public.rol_panel_activo() is not null);
create policy products_owner_insert on public.products for insert to authenticated with check (public.es_owner_activo());
create policy products_owner_update on public.products for update to authenticated
  using (public.es_owner_activo()) with check (public.es_owner_activo());
create policy products_owner_delete on public.products for delete to authenticated using (public.es_owner_activo());

-- Documentos de origen y costos: solo owner.
create policy documentos_owner_lectura on public.product_documents for select to authenticated using (public.es_owner_activo());
create policy documentos_owner_insert on public.product_documents for insert to authenticated with check (public.es_owner_activo());
create policy documentos_owner_delete on public.product_documents for delete to authenticated using (public.es_owner_activo());
create policy costos_owner_lectura on public.product_costs for select to authenticated using (public.es_owner_activo());

-- Precios de venta: públicos para productos publicables; el panel ve todos.
create policy precios_publicos on public.product_prices for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and p.situacion_origen in ('marca_verificada', 'generico_legitimo')));
create policy precios_panel on public.product_prices for select to authenticated using (public.rol_panel_activo() is not null);

-- Imágenes: públicas para productos publicables; owner y stock las gestionan.
create policy imagenes_publicas on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and p.situacion_origen in ('marca_verificada', 'generico_legitimo')));
create policy imagenes_panel on public.product_images for select to authenticated using (public.rol_panel_activo() is not null);
create policy imagenes_gestion_insert on public.product_images for insert to authenticated
  with check (public.rol_panel_activo() in ('owner', 'stock'));
create policy imagenes_gestion_update on public.product_images for update to authenticated
  using (public.rol_panel_activo() in ('owner', 'stock')) with check (public.rol_panel_activo() in ('owner', 'stock'));
create policy imagenes_gestion_delete on public.product_images for delete to authenticated
  using (public.rol_panel_activo() in ('owner', 'stock'));

-- Variantes (talles): públicas si activas y de producto publicable.
create policy variantes_publicas on public.product_variants for select to anon, authenticated
  using (activo and exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and p.situacion_origen in ('marca_verificada', 'generico_legitimo')));
create policy variantes_panel on public.product_variants for select to authenticated using (public.rol_panel_activo() is not null);
create policy variantes_owner_insert on public.product_variants for insert to authenticated with check (public.es_owner_activo());
create policy variantes_gestion_update on public.product_variants for update to authenticated
  using (public.rol_panel_activo() in ('owner', 'stock')) with check (public.rol_panel_activo() in ('owner', 'stock'));
create policy variantes_owner_delete on public.product_variants for delete to authenticated using (public.es_owner_activo());

-- Pedidos y reservas: sin acceso público. Lectura del panel (tabla 8.2).
create policy pedidos_panel on public.orders for select to authenticated using (public.rol_panel_activo() is not null);
create policy items_panel on public.order_items for select to authenticated using (public.rol_panel_activo() is not null);
create policy reservas_panel on public.reservas for select to authenticated using (public.rol_panel_activo() is not null);
create policy movimientos_panel on public.stock_movements for select to authenticated using (public.rol_panel_activo() is not null);

-- Pagos y auditoría: solo owner.
create policy pagos_owner on public.payments for select to authenticated using (public.es_owner_activo());
create policy eventos_pago_owner on public.payment_events for select to authenticated using (public.es_owner_activo());
create policy notificaciones_owner on public.mp_notificaciones for select to authenticated using (public.es_owner_activo());
create policy conciliaciones_owner on public.mp_conciliaciones for select to authenticated using (public.es_owner_activo());
create policy auditoria_owner on public.audit_log for select to authenticated using (public.es_owner_activo());

-- ---------------------------------------------------------------------------
-- 3. Funciones: propietario dedicado y EXECUTE según el catálogo 8.7.2
-- ---------------------------------------------------------------------------
grant create on schema public, privado to zm_privilegiado;  -- temporal: requerido para cambiar el propietario
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as firma
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado') and p.prosecdef
  loop
    execute format('alter function %s owner to zm_privilegiado', f.firma);
  end loop;
end $$;
revoke create on schema public, privado from zm_privilegiado;

revoke all on all functions in schema public from public;
revoke all on all functions in schema privado from public;
do $$ begin
  execute 'revoke all on all functions in schema public from anon, authenticated, service_role';
  execute 'revoke all on all functions in schema privado from anon, authenticated, service_role';
exception when undefined_object then null; end $$;

-- Para usuarios con sesión (cada función valida el rol por dentro).
grant execute on function public.es_owner_activo() to authenticated;
grant execute on function public.rol_panel_activo() to authenticated;
grant execute on function public.cambiar_situacion_origen(uuid, public.situacion_origen, text) to authenticated;
grant execute on function public.revisar_documento_origen(uuid, public.estado_revision, text) to authenticated;
grant execute on function public.registrar_acceso_documento(uuid) to authenticated;
grant execute on function public.ajustar_stock(uuid, integer, text) to authenticated;
grant execute on function public.cambiar_precio_venta(uuid, bigint) to authenticated;
grant execute on function public.cambiar_costo(uuid, bigint) to authenticated;
grant execute on function public.asignar_rol_usuario(uuid, text, public.rol_panel, boolean) to authenticated;
grant execute on function public.cambiar_estado_logistico(uuid, public.estado_pedido) to authenticated;
grant execute on function public.guardar_nota_pedido(uuid, text) to authenticated;
grant execute on function public.confirmar_pedido_manual(uuid) to authenticated;
grant execute on function public.cancelar_pedido(uuid, text) to authenticated;
grant execute on function public.reactivar_pedido_tardio(uuid) to authenticated;
grant execute on function public.registrar_reembolso_tardio(uuid, text) to authenticated;
grant execute on function public.resolver_caso_pago(uuid, text, text) to authenticated;

-- Solo el servidor (clave de servicio).
grant execute on function public.crear_pedido_con_reserva(public.canal_pedido, jsonb, jsonb, text) to service_role;
grant execute on function public.cancelar_pedido_publico(text) to service_role;
grant execute on function public.ejecutar_liberacion_reservas() to service_role;
grant execute on function public.procesar_estado_pago(text, text, public.estado_pago, text, bigint, text, bigint, timestamptz, public.origen_evento_pago) to service_role;
grant execute on function public.registrar_conciliacion(public.tipo_conciliacion, timestamptz, timestamptz, timestamptz, integer, jsonb, public.resultado_conciliacion) to service_role;
grant execute on function public.registrar_notificacion_mp(text, text, text, boolean) to service_role;
grant execute on function public.actualizar_notificacion_mp(uuid, public.estado_notificacion, text) to service_role;
