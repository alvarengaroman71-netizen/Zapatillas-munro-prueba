-- Zapatillas Munro · Migración 5: pedidos, reservas y operaciones de stock (Parte 1, sección 5; 9.1; 9.2)
-- Orden de bloqueo fijo: pedido, pago y variantes por identificador.

-- Código público del pedido: ZM- y 10 caracteres sin ambigüedades (no adivinable en la práctica).
create function privado.generar_codigo_pedido()
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_codigo text;
  i integer;
begin
  loop
    v_bytes := decode(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 'hex');
    v_codigo := 'ZM-';
    for i in 0..9 loop
      v_codigo := v_codigo || substr(v_alfabeto, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.orders o where o.codigo_publico = v_codigo);
  end loop;
  return v_codigo;
end;
$$;

-- Libera las reservas activas de un pedido (bloqueando variantes en orden). Interna.
-- Precondición: el llamador ya bloqueó el pedido.
create function privado.liberar_reservas_de_pedido(p_pedido uuid, p_motivo text, p_usuario uuid)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  v_total integer := 0;
begin
  perform 1 from public.product_variants v
  where v.id in (select rs.variant_id from public.reservas rs where rs.order_id = p_pedido and rs.estado = 'activa')
  order by v.id for update;

  for r in
    select rs.id, rs.variant_id, rs.cantidad from public.reservas rs
    where rs.order_id = p_pedido and rs.estado = 'activa'
    order by rs.variant_id
  loop
    update public.reservas set estado = 'liberada' where id = r.id and estado = 'activa';
    update public.product_variants
       set stock_disponible = stock_disponible + r.cantidad, stock_reservado = stock_reservado - r.cantidad
     where id = r.variant_id;
    insert into public.stock_movements (variant_id, tipo, delta_disponible, delta_reservado, motivo, referencia, usuario_id)
    values (r.variant_id, 'liberacion', r.cantidad, -r.cantidad, p_motivo, r.id, p_usuario);
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

-- Confirma las reservas activas de un pedido (venta). Interna. Precondición: pedido bloqueado.
create function privado.confirmar_reservas_de_pedido(p_pedido uuid, p_referencia uuid, p_usuario uuid)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r record;
  v_total integer := 0;
begin
  perform 1 from public.product_variants v
  where v.id in (select rs.variant_id from public.reservas rs where rs.order_id = p_pedido and rs.estado = 'activa')
  order by v.id for update;

  for r in
    select rs.id, rs.variant_id, rs.cantidad from public.reservas rs
    where rs.order_id = p_pedido and rs.estado = 'activa'
    order by rs.variant_id
  loop
    update public.reservas set estado = 'confirmada' where id = r.id and estado = 'activa';
    update public.product_variants set stock_reservado = stock_reservado - r.cantidad where id = r.variant_id;
    insert into public.stock_movements (variant_id, tipo, delta_disponible, delta_reservado, motivo, referencia, usuario_id)
    values (r.variant_id, 'confirmacion', 0, -r.cantidad, 'venta confirmada', coalesce(p_referencia, r.id), p_usuario);
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- crear_pedido_con_reserva (catálogo 8.7.2, etapa 3). Solo service_role.
-- p_items: [{"variante_id": uuid, "cantidad": int}, ...]
-- p_cliente: {"nombre", "telefono", "email", "notas"}
-- Precios, totales y stock salen de la base. Una misma clave de idempotencia devuelve el mismo pedido.
-- ---------------------------------------------------------------------------
create function public.crear_pedido_con_reserva(
  p_canal public.canal_pedido, p_items jsonb, p_cliente jsonb, p_clave_idempotencia text
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_existente public.orders;
  v_conf public.configuracion;
  v_items jsonb;
  v_faltantes jsonb;
  v_no_disponibles jsonb;
  v_total bigint;
  v_pedido public.orders;
  v_expira timestamptz;
  v_nombre text := nullif(trim(p_cliente ->> 'nombre'), '');
  v_telefono text := nullif(trim(p_cliente ->> 'telefono'), '');
  v_email text := nullif(lower(trim(p_cliente ->> 'email')), '');
  v_notas text := nullif(trim(p_cliente ->> 'notas'), '');
  r record;
  v_reserva uuid;
begin
  if p_clave_idempotencia is null or p_clave_idempotencia !~ '^[A-Za-z0-9_-]{16,80}$' then
    raise exception 'zm:clave_idempotencia_invalida' using errcode = 'P0001';
  end if;

  select * into v_existente from public.orders o where o.clave_idempotencia = p_clave_idempotencia;
  if found then
    return jsonb_build_object('pedido_id', v_existente.id, 'codigo', v_existente.codigo_publico,
      'total_centavos', v_existente.total_centavos, 'expira_en', v_existente.expira_en,
      'estado', v_existente.estado, 'repetido', true);
  end if;

  select * into v_conf from public.configuracion where id = 1;
  if p_canal = 'web' and not v_conf.compra_web_habilitada then
    raise exception 'zm:compra_web_deshabilitada' using errcode = 'P0001';
  end if;
  if v_nombre is null or length(v_nombre) > 120 then
    raise exception 'zm:nombre_invalido' using errcode = 'P0001';
  end if;
  if v_telefono is null or v_telefono !~ '^\+?[0-9 ()-]{8,25}$' then
    raise exception 'zm:telefono_invalido' using errcode = 'P0001';
  end if;
  if p_canal = 'web' and (v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200) then
    raise exception 'zm:email_invalido' using errcode = 'P0001';
  end if;
  if v_notas is not null and length(v_notas) > 1000 then
    raise exception 'zm:notas_demasiado_largas' using errcode = 'P0001';
  end if;

  -- Normalizar ítems: suma por variante, cantidades válidas.
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 20 then
    raise exception 'zm:items_invalidos' using errcode = 'P0001';
  end if;
  begin
    select jsonb_agg(jsonb_build_object('variante_id', x.variante_id, 'cantidad', x.cantidad) order by x.variante_id)
      into v_items
    from (
      select (e ->> 'variante_id')::uuid as variante_id, sum((e ->> 'cantidad')::integer) as cantidad
      from jsonb_array_elements(p_items) e
      group by 1
    ) x;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'zm:items_invalidos' using errcode = 'P0001';
  end;
  if exists (
    select 1 from jsonb_array_elements(v_items) e
    where (e ->> 'variante_id') is null or (e ->> 'cantidad')::integer is null
       or (e ->> 'cantidad')::integer < 1 or (e ->> 'cantidad')::integer > 10
  ) then
    raise exception 'zm:items_invalidos' using errcode = 'P0001';
  end if;

  -- Bloquear variantes en orden de identificador (5.5).
  perform 1 from public.product_variants v
  where v.id in (select (e ->> 'variante_id')::uuid from jsonb_array_elements(v_items) e)
  order by v.id for update;

  -- Reintento simultáneo con la misma clave: ahora sí se ve el pedido ya confirmado.
  select * into v_existente from public.orders o where o.clave_idempotencia = p_clave_idempotencia;
  if found then
    return jsonb_build_object('pedido_id', v_existente.id, 'codigo', v_existente.codigo_publico,
      'total_centavos', v_existente.total_centavos, 'expira_en', v_existente.expira_en,
      'estado', v_existente.estado, 'repetido', true);
  end if;

  -- Producto vigente y publicable (mecanismo 12).
  select coalesce(jsonb_agg(e ->> 'variante_id'), '[]'::jsonb) into v_no_disponibles
  from jsonb_array_elements(v_items) e
  where not exists (
    select 1 from public.product_variants v
    join public.products p on p.id = v.product_id
    where v.id = (e ->> 'variante_id')::uuid
      and v.activo and p.activo and not p.archivado
      and p.situacion_origen in ('marca_verificada', 'generico_legitimo')
      and exists (select 1 from public.product_prices pp where pp.product_id = p.id and pp.vigente_desde <= now())
  );
  if jsonb_array_length(v_no_disponibles) > 0 then
    raise exception 'zm:producto_no_disponible' using errcode = 'P0001', detail = v_no_disponibles::text;
  end if;

  -- Stock disponible para todos los ítems (sin sobreventa).
  select coalesce(jsonb_agg(jsonb_build_object('variante_id', v.id, 'disponible', v.stock_disponible)), '[]'::jsonb)
    into v_faltantes
  from jsonb_array_elements(v_items) e
  join public.product_variants v on v.id = (e ->> 'variante_id')::uuid
  where v.stock_disponible < (e ->> 'cantidad')::integer;
  if jsonb_array_length(v_faltantes) > 0 then
    raise exception 'zm:sin_stock' using errcode = 'P0001', detail = v_faltantes::text;
  end if;

  -- Totales con el precio vigente de la base.
  select sum(
    (select pp.precio_venta_centavos from public.product_prices pp
      where pp.product_id = v.product_id and pp.vigente_desde <= now()
      order by pp.vigente_desde desc limit 1) * (e ->> 'cantidad')::integer
  ) into v_total
  from jsonb_array_elements(v_items) e
  join public.product_variants v on v.id = (e ->> 'variante_id')::uuid;

  v_expira := case when p_canal = 'web'
    then now() + make_interval(mins => v_conf.reserva_web_minutos)
    else now() + make_interval(hours => v_conf.reserva_whatsapp_horas) end;

  insert into public.orders (codigo_publico, estado, canal, total_centavos, cliente_nombre, cliente_email,
                             cliente_telefono, notas, clave_idempotencia, expira_en)
  values (privado.generar_codigo_pedido(),
          case when p_canal = 'web' then 'pendiente_pago'::public.estado_pedido else 'pendiente_confirmacion'::public.estado_pedido end,
          p_canal, v_total, v_nombre, v_email, v_telefono, v_notas, p_clave_idempotencia, v_expira)
  returning * into v_pedido;

  for r in
    select v.id as variante_id, (e ->> 'cantidad')::integer as cantidad, p.nombre, s.codigo as talle,
      (select pp.precio_venta_centavos from public.product_prices pp
        where pp.product_id = v.product_id and pp.vigente_desde <= now()
        order by pp.vigente_desde desc limit 1) as precio
    from jsonb_array_elements(v_items) e
    join public.product_variants v on v.id = (e ->> 'variante_id')::uuid
    join public.products p on p.id = v.product_id
    join public.sizes s on s.id = v.size_id
    order by v.id
  loop
    insert into public.order_items (order_id, variant_id, nombre_snapshot, talle_snapshot, precio_unitario_centavos, cantidad)
    values (v_pedido.id, r.variante_id, r.nombre, r.talle, r.precio, r.cantidad);
    insert into public.reservas (variant_id, order_id, cantidad, estado, expira_en)
    values (r.variante_id, v_pedido.id, r.cantidad, 'activa', v_expira)
    returning id into v_reserva;
    update public.product_variants
       set stock_disponible = stock_disponible - r.cantidad, stock_reservado = stock_reservado + r.cantidad
     where id = r.variante_id;
    insert into public.stock_movements (variant_id, tipo, delta_disponible, delta_reservado, motivo, referencia)
    values (r.variante_id, 'reserva', -r.cantidad, r.cantidad, 'pedido ' || v_pedido.codigo_publico, v_reserva);
  end loop;

  perform privado.registrar_auditoria('pedido_creado', 'orders', v_pedido.id::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico, 'canal', p_canal, 'total_centavos', v_total), 'cliente');

  return jsonb_build_object('pedido_id', v_pedido.id, 'codigo', v_pedido.codigo_publico,
    'total_centavos', v_total, 'expira_en', v_expira, 'estado', v_pedido.estado, 'repetido', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirmar un pedido por WhatsApp (9.2). owner o ventas.
-- ---------------------------------------------------------------------------
create function public.confirmar_pedido_manual(p_pedido uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_pedido public.orders;
begin
  v_uid := privado.exigir_rol(array['owner', 'ventas']::public.rol_panel[]);
  select * into v_pedido from public.orders o where o.id = p_pedido for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if v_pedido.canal <> 'whatsapp' or v_pedido.estado <> 'pendiente_confirmacion' then
    raise exception 'zm:pedido_no_confirmable' using errcode = 'P0001', detail = v_pedido.estado::text;
  end if;
  -- Decide el estado registrado: si la reserva ya fue liberada, no se confirma.
  if not exists (select 1 from public.reservas rs where rs.order_id = p_pedido and rs.estado = 'activa') then
    raise exception 'zm:reserva_no_activa' using errcode = 'P0001';
  end if;
  perform privado.confirmar_reservas_de_pedido(p_pedido, null, v_uid);
  update public.orders set estado = 'a_coordinar' where id = p_pedido;
  perform privado.registrar_auditoria('pedido_confirmado', 'orders', p_pedido::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancelar un pedido pendiente desde el panel. owner o ventas.
-- ---------------------------------------------------------------------------
create function public.cancelar_pedido(p_pedido uuid, p_motivo text)
returns void
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_pedido public.orders;
begin
  v_uid := privado.exigir_rol(array['owner', 'ventas']::public.rol_panel[]);
  if p_motivo is null or length(trim(p_motivo)) < 3 then
    raise exception 'zm:motivo_obligatorio' using errcode = 'P0001';
  end if;
  select * into v_pedido from public.orders o where o.id = p_pedido for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if v_pedido.estado not in ('pendiente_pago', 'pendiente_confirmacion') then
    raise exception 'zm:pedido_no_cancelable' using errcode = 'P0001', detail = v_pedido.estado::text;
  end if;
  perform privado.liberar_reservas_de_pedido(p_pedido, 'cancelado: ' || trim(p_motivo), v_uid);
  update public.orders set estado = 'cancelado' where id = p_pedido;
  perform privado.registrar_auditoria('pedido_cancelado', 'orders', p_pedido::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico, 'motivo', trim(p_motivo)));
end;
$$;

-- Cancelación por el propio cliente desde su enlace de seguimiento (9.1). Solo service_role.
create function public.cancelar_pedido_publico(p_codigo text)
returns public.estado_pedido
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_pedido public.orders;
begin
  select * into v_pedido from public.orders o where o.codigo_publico = p_codigo for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if v_pedido.estado not in ('pendiente_pago', 'pendiente_confirmacion') then
    return v_pedido.estado;
  end if;
  perform privado.liberar_reservas_de_pedido(v_pedido.id, 'cancelado por el cliente', null);
  update public.orders set estado = 'cancelado' where id = v_pedido.id;
  perform privado.registrar_auditoria('pedido_cancelado', 'orders', v_pedido.id::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico, 'motivo', 'cliente'), 'cliente');
  return 'cancelado';
end;
$$;

-- ---------------------------------------------------------------------------
-- Job: liberar reservas vencidas (5.4). Esquema privado: no se expone por la API.
-- Lo ejecuta pg_cron (migración 10) o, si no está disponible, la ruta programada del servidor
-- mediante el envoltorio public.ejecutar_liberacion_reservas (solo service_role).
-- ---------------------------------------------------------------------------
create function privado.liberar_reservas_vencidas()
returns integer
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_pedido public.orders;
  v_total integer := 0;
begin
  for v_pedido in
    select * from public.orders o
    where o.estado in ('pendiente_pago', 'pendiente_confirmacion') and o.expira_en < now()
    order by o.expira_en
    for update skip locked
  loop
    perform privado.liberar_reservas_de_pedido(v_pedido.id, 'reserva vencida', null);
    update public.orders set estado = 'expirado' where id = v_pedido.id;
    perform privado.registrar_auditoria('pedido_expirado', 'orders', v_pedido.id::text,
      jsonb_build_object('codigo', v_pedido.codigo_publico), 'sistema');
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

create function public.ejecutar_liberacion_reservas()
returns integer
language sql volatile security definer
set search_path = ''
as $$ select privado.liberar_reservas_vencidas() $$;
