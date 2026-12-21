-- Zapatillas Munro · Migración 2: tablas (Parte 1, sección 4)
-- Montos en centavos (enteros). Fechas en timestamptz.

create table public.configuracion (
  id smallint primary key default 1 check (id = 1),
  nombre_tienda text not null default 'Zapatillas Munro',
  whatsapp_numero text,                          -- solo dígitos con código de país; lo carga el cliente
  reserva_web_minutos integer not null default 30 check (reserva_web_minutos between 5 and 1440),
  reserva_whatsapp_horas integer not null default 24 check (reserva_whatsapp_horas between 1 and 168),
  verificacion_pago_minutos integer not null default 10 check (verificacion_pago_minutos between 1 and 60),
  compra_web_habilitada boolean not null default false, -- se habilita solo después de validar pagos (Parte 1, 10)
  texto_envios text not null default 'El envío se coordina por WhatsApp después de la compra.',
  texto_privacidad text,                         -- lo provee el cliente o su asesor (8.6)
  texto_terminos text,
  texto_garantia text,
  actualizado_en timestamptz not null default now()
);
insert into public.configuracion (id) values (1);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  rol public.rol_panel not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  creado_en timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  orden integer not null default 0
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references public.brands(id),
  category_id uuid not null references public.categories(id),
  nombre text not null check (length(nombre) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  modelo text,
  colorway text,
  descripcion text not null default '',
  situacion_origen public.situacion_origen not null default 'pendiente',
  activo boolean not null default false,
  archivado boolean not null default false,
  destacado boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- Mecanismo 2 (7.2): un producto no publicable nunca está activo.
  constraint producto_publicable check (activo = false or situacion_origen in ('marca_verificada', 'generico_legitimo')),
  -- Mecanismo 3 (7.2): coherencia con la marca.
  constraint producto_coherencia_marca check (
    (situacion_origen <> 'marca_verificada' or brand_id is not null)
    and (situacion_origen <> 'generico_legitimo' or brand_id is null)
  ),
  -- Un producto archivado no está activo.
  constraint producto_archivado_inactivo check (archivado = false or activo = false)
);
create index products_categoria_idx on public.products(category_id);
create index products_marca_idx on public.products(brand_id);

create table public.product_documents (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  tipo public.tipo_documento_origen not null,
  nombre_original text not null check (length(nombre_original) between 1 and 255),
  mime_type text not null,
  tamano_bytes bigint not null check (tamano_bytes > 0),
  hash_sha256 text not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  storage_path_privado text not null unique,
  subido_por uuid not null default auth.uid() references public.profiles(id),
  subido_en timestamptz not null default now(),
  estado_revision public.estado_revision not null default 'pendiente',
  revisado_por uuid references public.profiles(id),
  revisado_en timestamptz,
  nota_revision text,
  reemplaza_a uuid references public.product_documents(id),
  constraint documento_revision_coherente check (
    (estado_revision = 'pendiente' and revisado_por is null and revisado_en is null)
    or (estado_revision <> 'pendiente' and revisado_por is not null and revisado_en is not null)
  )
);
create index product_documents_producto_idx on public.product_documents(product_id);

create table public.product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  precio_venta_centavos bigint not null check (precio_venta_centavos > 0),
  moneda text not null default 'ARS' check (moneda = 'ARS'),
  vigente_desde timestamptz not null default now(),
  creado_por uuid references public.profiles(id)
);
create index product_prices_vigencia_idx on public.product_prices(product_id, vigente_desde desc);

create table public.product_costs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  costo_centavos bigint not null check (costo_centavos >= 0),
  moneda text not null default 'ARS' check (moneda = 'ARS'),
  vigente_desde timestamptz not null default now(),
  creado_por uuid references public.profiles(id)
);
create index product_costs_vigencia_idx on public.product_costs(product_id, vigente_desde desc);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null unique,
  alt_text text not null default '' check (length(alt_text) <= 200),
  orden integer not null default 0,
  es_principal boolean not null default false,
  creado_en timestamptz not null default now()
);
create unique index product_images_una_principal on public.product_images(product_id) where es_principal;

create table public.sizes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  sistema public.sistema_talle not null default 'AR',
  orden integer not null default 0,
  unique (codigo, sistema)
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size_id uuid not null references public.sizes(id),
  sku text unique,
  stock_disponible integer not null default 0,
  stock_reservado integer not null default 0,
  activo boolean not null default true,
  constraint variante_stock_no_negativo check (stock_disponible >= 0 and stock_reservado >= 0),
  unique (product_id, size_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  codigo_publico text not null unique,
  estado public.estado_pedido not null,
  canal public.canal_pedido not null,
  total_centavos bigint not null check (total_centavos > 0),
  cliente_nombre text not null,
  cliente_email text,
  cliente_telefono text not null,
  notas text,
  notas_internas text,
  clave_idempotencia text not null unique,
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  actualizado_en timestamptz not null default now()
);
create index orders_estado_idx on public.orders(estado, expira_en);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  nombre_snapshot text not null,
  talle_snapshot text not null,
  precio_unitario_centavos bigint not null check (precio_unitario_centavos > 0),
  cantidad integer not null check (cantidad > 0)
  -- Nunca incluye costo (Parte 1, sección 4).
);
create index order_items_pedido_idx on public.order_items(order_id);
create index order_items_variante_idx on public.order_items(variant_id);

create table public.reservas (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  cantidad integer not null check (cantidad > 0),
  estado public.estado_reserva not null default 'activa',
  expira_en timestamptz not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
-- No puede haber dos reservas vigentes iguales para el mismo pedido (5.5).
create unique index reservas_vigente_unica on public.reservas(order_id, variant_id) where estado in ('activa', 'confirmada');
create index reservas_estado_idx on public.reservas(estado, expira_en);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete restrict,
  proveedor text not null default 'mercadopago',
  referencia_externa text not null unique,       -- identificador del pago en Mercado Pago
  referencia_pedido text,                        -- external_reference informada (código público del pedido)
  estado public.estado_pago not null,
  mp_estado_detalle text,
  mp_fecha_actualizacion timestamptz,
  monto_centavos bigint not null,
  moneda text not null,
  monto_reembolsado_centavos bigint not null default 0,
  verificado_en timestamptz,
  es_tardio boolean not null default false,
  resolucion_tardia public.resolucion_tardia not null default 'no_aplica',
  referencia_reembolso text,
  anomalia public.anomalia_pago not null default 'ninguna',
  anomalia_nota text,
  anomalia_resuelta_por uuid references public.profiles(id),
  anomalia_resuelta_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index payments_pedido_idx on public.payments(order_id);

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments(id) on delete restrict,
  mp_payment_id text not null,
  origen public.origen_evento_pago not null,
  mp_estado public.estado_pago,
  mp_fecha_actualizacion timestamptz,
  resultado public.resultado_evento_pago not null,
  detalle text,
  observado_en timestamptz not null default now()
);
create index payment_events_pago_idx on public.payment_events(payment_id);

create table public.mp_notificaciones (
  id uuid primary key default gen_random_uuid(),
  mp_payment_id text,
  tipo text not null,
  request_id text,
  firma_valida boolean not null,
  estado_proceso public.estado_notificacion not null default 'recibida',
  intentos integer not null default 0,
  recibida_en timestamptz not null default now(),
  procesada_en timestamptz,
  error_resumen text
);
create index mp_notificaciones_estado_idx on public.mp_notificaciones(estado_proceso, recibida_en);

create table public.mp_conciliaciones (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_conciliacion not null,
  iniciada_en timestamptz not null,
  finalizada_en timestamptz not null default now(),
  ventana_desde timestamptz,
  ventana_hasta timestamptz,
  pagos_revisados integer not null default 0,
  diferencias jsonb not null default '[]'::jsonb,
  resultado public.resultado_conciliacion not null
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  tipo public.tipo_movimiento not null,
  delta_disponible integer not null,
  delta_reservado integer not null,
  motivo text,
  referencia uuid,
  usuario_id uuid references public.profiles(id),
  creado_en timestamptz not null default now(),
  constraint movimiento_ajuste_con_motivo check (tipo <> 'ajuste' or (motivo is not null and length(trim(motivo)) >= 3))
);
create index stock_movements_variante_idx on public.stock_movements(variant_id, creado_en desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  usuario_id uuid,
  actor text not null default 'usuario',         -- 'usuario', 'servicio', 'sistema' o 'cliente'
  accion text not null,
  entidad text not null,
  entidad_id text,
  datos jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);
create index audit_log_fecha_idx on public.audit_log(creado_en desc);
create index audit_log_entidad_idx on public.audit_log(entidad, entidad_id);
