-- Zapatillas Munro · Migración 6: pagos, pagos tardíos y reconciliación (Parte 1, 5.7 y 9.4)
-- Toda decisión usa datos que el servidor ya verificó contra la API oficial de Mercado Pago.
-- Los reembolsos son siempre manuales.

-- Transiciones permitidas (9.4.4, punto 3). Interna, inmutable.
create function privado.transicion_pago_permitida(p_desde public.estado_pago, p_hacia public.estado_pago)
returns boolean
language sql immutable security definer
set search_path = ''
as $$
  select case
    when p_desde is null then p_hacia in ('pendiente', 'en_proceso', 'aprobado', 'rechazado', 'cancelado')
    when p_desde = 'pendiente' then p_hacia in ('en_proceso', 'aprobado', 'rechazado', 'cancelado')
    when p_desde = 'en_proceso' then p_hacia in ('aprobado', 'rechazado', 'cancelado')
    when p_desde = 'aprobado' then p_hacia in ('reembolsado', 'contracargo')
    else false
  end
$$;

-- Salto hacia adelante por avisos perdidos (9.4.4, punto 5): se guarda el estado real y se marca inconsistente.
create function privado.es_salto_adelante(p_desde public.estado_pago, p_hacia public.estado_pago)
returns boolean
language sql immutable security definer
set search_path = ''
as $$
  select (p_desde is null or p_desde in ('pendiente', 'en_proceso')) and p_hacia in ('reembolsado', 'contracargo')
$$;

-- ---------------------------------------------------------------------------
-- Bandeja de avisos (9.4.1). Solo service_role.
-- ---------------------------------------------------------------------------
create function public.registrar_notificacion_mp(p_mp_payment_id text, p_tipo text, p_request_id text, p_firma_valida boolean)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.mp_notificaciones (mp_payment_id, tipo, request_id, firma_valida,
                                        estado_proceso, intentos)
  values (left(p_mp_payment_id, 64), left(coalesce(p_tipo, 'desconocido'), 64), left(p_request_id, 128),
          coalesce(p_firma_valida, false),
          case when coalesce(p_firma_valida, false) then 'recibida'::public.estado_notificacion
               else 'descartada'::public.estado_notificacion end,
          0)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.actualizar_notificacion_mp(p_id uuid, p_estado public.estado_notificacion, p_error text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.mp_notificaciones
     set estado_proceso = p_estado,
         intentos = intentos + 1,
         procesada_en = case when p_estado in ('procesada', 'descartada') then now() else procesada_en end,
         error_resumen = left(p_error, 300)
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- procesar_estado_pago (catálogo 8.7.2, etapa 4). Solo service_role.
-- Única vía de cambio para el webhook, la reconciliación y la verificación previa a reactivar.
-- ---------------------------------------------------------------------------
create function public.procesar_estado_pago(
  p_mp_payment_id text,
  p_referencia_pedido text,
  p_estado public.estado_pago,
  p_mp_estado_detalle text,
  p_monto_centavos bigint,
  p_moneda text,
  p_monto_reembolsado_centavos bigint,
  p_mp_fecha_actualizacion timestamptz,
  p_origen public.origen_evento_pago
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_pedido public.orders;
  v_hay_pedido boolean := false;
  v_pago public.payments;
  v_insertado uuid;
  v_anterior public.estado_pago;
  v_resultado public.resultado_evento_pago;
  v_efecto text := 'ninguno';
  v_anomalia public.anomalia_pago := 'ninguna';
  v_detalle text;
  v_aplicar boolean := false;
begin
  if p_mp_payment_id is null or p_mp_payment_id !~ '^[0-9A-Za-z_-]{1,64}$' then
    raise exception 'zm:pago_id_invalido' using errcode = 'P0001';
  end if;
  if p_mp_fecha_actualizacion is null or p_estado is null or p_monto_centavos is null or p_moneda is null then
    raise exception 'zm:datos_pago_incompletos' using errcode = 'P0001';
  end if;
  if p_origen = 'panel' then
    raise exception 'zm:origen_invalido' using errcode = 'P0001';
  end if;

  -- 1. Bloquear el pedido (orden fijo: pedido, pago, variantes).
  if p_referencia_pedido is not null then
    select * into v_pedido from public.orders o where o.codigo_publico = p_referencia_pedido for update;
    v_hay_pedido := found;
  end if;

  -- 2. Tomar o crear el pago y bloquearlo (idempotencia por pago).
  insert into public.payments (order_id, referencia_externa, referencia_pedido, estado, mp_estado_detalle,
                               mp_fecha_actualizacion, monto_centavos, moneda, monto_reembolsado_centavos, verificado_en)
  values (case when v_hay_pedido then v_pedido.id end, p_mp_payment_id, left(p_referencia_pedido, 64), p_estado,
          left(p_mp_estado_detalle, 120), p_mp_fecha_actualizacion, p_monto_centavos, p_moneda,
          coalesce(p_monto_reembolsado_centavos, 0), now())
  on conflict (referencia_externa) do nothing
  returning id into v_insertado;

  select * into v_pago from public.payments pg where pg.referencia_externa = p_mp_payment_id for update;

  if v_insertado is not null then
    v_anterior := null;
    if privado.transicion_pago_permitida(null, p_estado) then
      v_aplicar := true;
      v_resultado := 'aplicado';
    else
      -- Primer estado observado ya final (reembolsado o contracargo): salto por avisos perdidos.
      v_resultado := 'anomalia';
      v_anomalia := 'estado_inconsistente';
      v_detalle := 'primer_estado_' || p_estado::text;
    end if;
  else
    v_anterior := v_pago.estado;
    if v_pago.mp_fecha_actualizacion is not null and p_mp_fecha_actualizacion < v_pago.mp_fecha_actualizacion then
      v_resultado := 'obsoleto';
    elsif v_pago.mp_fecha_actualizacion is not null and p_mp_fecha_actualizacion = v_pago.mp_fecha_actualizacion then
      if p_estado = v_pago.estado then
        v_resultado := 'ya_aplicado';
        update public.payments set verificado_en = now(),
               monto_reembolsado_centavos = greatest(monto_reembolsado_centavos, coalesce(p_monto_reembolsado_centavos, 0))
         where id = v_pago.id;
      else
        v_resultado := 'obsoleto';
        v_detalle := 'misma_fecha_estado_distinto';
      end if;
    elsif p_estado = v_pago.estado then
      v_resultado := 'aplicado';
      v_detalle := 'sin_cambio_de_estado';
      update public.payments
         set mp_fecha_actualizacion = p_mp_fecha_actualizacion, mp_estado_detalle = left(p_mp_estado_detalle, 120),
             monto_reembolsado_centavos = coalesce(p_monto_reembolsado_centavos, 0), verificado_en = now()
       where id = v_pago.id;
    elsif privado.transicion_pago_permitida(v_pago.estado, p_estado) then
      v_aplicar := true;
      v_resultado := 'aplicado';
    elsif privado.es_salto_adelante(v_pago.estado, p_estado) then
      v_resultado := 'anomalia';
      v_anomalia := 'estado_inconsistente';
      v_detalle := 'salto_' || v_pago.estado::text || '_a_' || p_estado::text;
      update public.payments
         set estado = p_estado, mp_fecha_actualizacion = p_mp_fecha_actualizacion,
             mp_estado_detalle = left(p_mp_estado_detalle, 120), monto_centavos = p_monto_centavos,
             monto_reembolsado_centavos = coalesce(p_monto_reembolsado_centavos, 0), verificado_en = now()
       where id = v_pago.id;
    else
      v_resultado := 'no_permitido';
      v_anomalia := 'estado_inconsistente';
      v_detalle := 'transicion_' || v_pago.estado::text || '_a_' || p_estado::text;
    end if;
  end if;

  if v_aplicar then
    update public.payments
       set estado = p_estado, mp_fecha_actualizacion = p_mp_fecha_actualizacion,
           mp_estado_detalle = left(p_mp_estado_detalle, 120), monto_centavos = p_monto_centavos, moneda = p_moneda,
           monto_reembolsado_centavos = coalesce(p_monto_reembolsado_centavos, 0), verificado_en = now(),
           order_id = coalesce(order_id, case when v_hay_pedido then v_pedido.id end)
     where id = v_pago.id
     returning * into v_pago;

    -- Solo la transición hacia aprobado genera efectos sobre un pedido (9.4.4, punto 5).
    if p_estado = 'aprobado' then
      if not v_hay_pedido then
        v_anomalia := 'referencia_desconocida';
      elsif p_moneda <> 'ARS' or p_monto_centavos <> v_pedido.total_centavos then
        v_anomalia := 'monto_distinto';
      elsif v_pedido.canal <> 'web' then
        v_anomalia := 'estado_inconsistente';
        v_detalle := 'pedido_no_admite_pagos';
      elsif exists (
        select 1 from public.payments o
        where o.order_id = v_pedido.id and o.id <> v_pago.id and o.estado = 'aprobado'
      ) then
        v_anomalia := 'pago_duplicado';
      elsif coalesce(p_monto_reembolsado_centavos, 0) > 0 then
        v_anomalia := 'estado_inconsistente';
        v_detalle := 'aprobado_con_reembolso';
      elsif v_pedido.estado = 'pendiente_pago'
            and exists (select 1 from public.reservas rs where rs.order_id = v_pedido.id and rs.estado = 'activa') then
        -- Decide el estado registrado, no el reloj (5.7.1).
        perform privado.confirmar_reservas_de_pedido(v_pedido.id, v_pago.id, null);
        update public.orders set estado = 'pagado' where id = v_pedido.id;
        v_efecto := 'pedido_pagado';
        perform privado.registrar_auditoria('pedido_pagado', 'orders', v_pedido.id::text,
          jsonb_build_object('codigo', v_pedido.codigo_publico, 'pago', v_pago.id), 'servicio');
      elsif v_pedido.estado in ('pendiente_pago', 'expirado', 'cancelado') then
        -- Pago tardío: a revisión, sin tocar el stock (5.7.1).
        update public.payments set es_tardio = true, resolucion_tardia = 'pendiente' where id = v_pago.id;
        update public.orders set estado = 'requiere_revision' where id = v_pedido.id;
        v_efecto := 'pago_tardio';
        perform privado.registrar_auditoria('pago_tardio_registrado', 'orders', v_pedido.id::text,
          jsonb_build_object('codigo', v_pedido.codigo_publico, 'pago', v_pago.id,
                             'estado_anterior_pedido', v_pedido.estado), 'servicio');
      else
        v_anomalia := 'estado_inconsistente';
        v_detalle := 'pedido_en_estado_' || v_pedido.estado::text;
      end if;
    elsif p_estado in ('reembolsado', 'contracargo') and v_hay_pedido
          and v_pedido.estado in ('pagado', 'preparando', 'enviado', 'entregado') then
      -- Se detecta y se señala; el pedido y el stock no cambian (Parte 2, sección 6).
      v_anomalia := 'estado_inconsistente';
      v_detalle := p_estado::text || '_sobre_pedido_' || v_pedido.estado::text;
    end if;
  end if;

  if v_anomalia <> 'ninguna' then
    if v_resultado = 'aplicado' then
      v_resultado := 'anomalia';
    end if;
    update public.payments
       set anomalia = case when anomalia = 'ninguna' or anomalia_resuelta_en is not null then v_anomalia else anomalia end,
           anomalia_nota = coalesce(v_detalle, v_anomalia::text),
           anomalia_resuelta_por = case when anomalia = 'ninguna' or anomalia_resuelta_en is not null then null else anomalia_resuelta_por end,
           anomalia_resuelta_en = case when anomalia = 'ninguna' or anomalia_resuelta_en is not null then null else anomalia_resuelta_en end
     where id = v_pago.id;
    perform privado.registrar_auditoria('pago_anomalia', 'payments', v_pago.id::text,
      jsonb_build_object('anomalia', v_anomalia, 'detalle', v_detalle,
                         'pedido', case when v_hay_pedido then v_pedido.codigo_publico end), 'servicio');
  end if;

  insert into public.payment_events (payment_id, mp_payment_id, origen, mp_estado, mp_fecha_actualizacion, resultado, detalle)
  values (v_pago.id, p_mp_payment_id, p_origen, p_estado, p_mp_fecha_actualizacion, v_resultado, v_detalle);

  return jsonb_build_object('pago_id', v_pago.id, 'resultado', v_resultado, 'efecto', v_efecto,
                            'anomalia', v_anomalia, 'estado_anterior', v_anterior);
end;
$$;

-- ---------------------------------------------------------------------------
-- reactivar_pedido_tardio (5.7.2). owner activo (decisión 15).
-- El servidor ya consultó Mercado Pago y aplicó el estado con procesar_estado_pago.
-- Devuelve un resultado; los casos sin stock o no válidos se auditan sin modificar nada.
-- ---------------------------------------------------------------------------
create function public.reactivar_pedido_tardio(p_pedido uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_conf public.configuracion;
  v_pedido public.orders;
  v_pago public.payments;
  v_no_disponibles jsonb;
  v_faltantes jsonb;
  r record;
  v_reserva uuid;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  select * into v_conf from public.configuracion where id = 1;

  -- Paso 1: bloquear el pedido.
  select * into v_pedido from public.orders o where o.id = p_pedido for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if v_pedido.estado <> 'requiere_revision' then
    return jsonb_build_object('resultado', 'ya_resuelto', 'estado', v_pedido.estado);
  end if;

  -- Paso 2: bloquear el pago tardío y exigir sus condiciones.
  select * into v_pago from public.payments pg
  where pg.order_id = p_pedido and pg.es_tardio and pg.resolucion_tardia = 'pendiente'
  order by pg.creado_en desc limit 1
  for update;
  if not found or v_pago.estado <> 'aprobado' or v_pago.anomalia <> 'ninguna'
     or v_pago.monto_reembolsado_centavos <> 0 or v_pago.monto_centavos <> v_pedido.total_centavos
     or v_pago.moneda <> 'ARS'
     or v_pago.verificado_en is null
     or v_pago.verificado_en < now() - make_interval(mins => v_conf.verificacion_pago_minutos) then
    perform privado.registrar_auditoria('reactivacion_intentada', 'orders', p_pedido::text,
      jsonb_build_object('resultado', 'pago_no_valido', 'pago', v_pago.id));
    return jsonb_build_object('resultado', 'pago_no_valido');
  end if;

  -- Paso 3: bloquear variantes en orden de identificador.
  perform 1 from public.product_variants v
  where v.id in (select oi.variant_id from public.order_items oi where oi.order_id = p_pedido)
  order by v.id for update;

  -- Paso 4: verificar con todo bloqueado.
  select coalesce(jsonb_agg(oi.talle_snapshot || ' · ' || oi.nombre_snapshot), '[]'::jsonb) into v_no_disponibles
  from public.order_items oi
  join public.product_variants v on v.id = oi.variant_id
  join public.products p on p.id = v.product_id
  where oi.order_id = p_pedido
    and not (v.activo and p.activo and not p.archivado and p.situacion_origen in ('marca_verificada', 'generico_legitimo'));
  if jsonb_array_length(v_no_disponibles) > 0 then
    perform privado.registrar_auditoria('reactivacion_intentada', 'orders', p_pedido::text,
      jsonb_build_object('resultado', 'producto_no_disponible', 'items', v_no_disponibles, 'pago', v_pago.id));
    return jsonb_build_object('resultado', 'producto_no_disponible', 'items', v_no_disponibles);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('talle', oi.talle_snapshot, 'producto', oi.nombre_snapshot,
                                               'pedido', oi.cantidad, 'disponible', v.stock_disponible)), '[]'::jsonb)
    into v_faltantes
  from public.order_items oi
  join public.product_variants v on v.id = oi.variant_id
  where oi.order_id = p_pedido and v.stock_disponible < oi.cantidad;
  if jsonb_array_length(v_faltantes) > 0 then
    -- Paso 5: sin stock, nada cambia; queda auditado.
    perform privado.registrar_auditoria('reactivacion_intentada', 'orders', p_pedido::text,
      jsonb_build_object('resultado', 'sin_stock', 'faltantes', v_faltantes, 'pago', v_pago.id));
    return jsonb_build_object('resultado', 'sin_stock', 'faltantes', v_faltantes);
  end if;

  -- Paso 6: reservar y confirmar en la misma transacción, con reservas nuevas.
  for r in
    select oi.variant_id, oi.cantidad from public.order_items oi where oi.order_id = p_pedido order by oi.variant_id
  loop
    update public.product_variants set stock_disponible = stock_disponible - r.cantidad where id = r.variant_id;
    insert into public.reservas (variant_id, order_id, cantidad, estado, expira_en)
    values (r.variant_id, p_pedido, r.cantidad, 'confirmada', now())
    returning id into v_reserva;
    insert into public.stock_movements (variant_id, tipo, delta_disponible, delta_reservado, motivo, referencia, usuario_id)
    values (r.variant_id, 'reserva', -r.cantidad, r.cantidad, 'reactivación de pago tardío', v_pago.id, v_uid),
           (r.variant_id, 'confirmacion', 0, -r.cantidad, 'reactivación de pago tardío', v_pago.id, v_uid);
  end loop;

  update public.orders set estado = 'pagado' where id = p_pedido;
  update public.payments set resolucion_tardia = 'reactivado' where id = v_pago.id;
  insert into public.payment_events (payment_id, mp_payment_id, origen, mp_estado, mp_fecha_actualizacion, resultado, detalle)
  values (v_pago.id, v_pago.referencia_externa, 'reactivacion', v_pago.estado, v_pago.mp_fecha_actualizacion, 'aplicado', 'pedido_reactivado');
  perform privado.registrar_auditoria('pedido_reactivado', 'orders', p_pedido::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico, 'pago', v_pago.id));

  -- Paso 7: la transacción confirma al terminar la función.
  return jsonb_build_object('resultado', 'reactivado');
end;
$$;

-- ---------------------------------------------------------------------------
-- registrar_reembolso_tardio (5.7.3). owner activo. El reembolso se hizo a mano en Mercado Pago.
-- ---------------------------------------------------------------------------
create function public.registrar_reembolso_tardio(p_pedido uuid, p_referencia text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_pedido public.orders;
  v_pago public.payments;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_referencia is null or trim(p_referencia) !~ '^[0-9A-Za-z_-]{3,64}$' then
    raise exception 'zm:referencia_reembolso_obligatoria' using errcode = 'P0001';
  end if;
  select * into v_pedido from public.orders o where o.id = p_pedido for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if v_pedido.estado <> 'requiere_revision' then
    return jsonb_build_object('resultado', 'ya_resuelto', 'estado', v_pedido.estado);
  end if;
  select * into v_pago from public.payments pg
  where pg.order_id = p_pedido and pg.es_tardio and pg.resolucion_tardia = 'pendiente'
  order by pg.creado_en desc limit 1
  for update;
  if not found then
    return jsonb_build_object('resultado', 'ya_resuelto', 'estado', v_pedido.estado);
  end if;

  update public.payments set resolucion_tardia = 'reembolsado', referencia_reembolso = trim(p_referencia) where id = v_pago.id;
  update public.orders set estado = 'cancelado' where id = p_pedido;
  insert into public.payment_events (payment_id, mp_payment_id, origen, mp_estado, mp_fecha_actualizacion, resultado, detalle)
  values (v_pago.id, v_pago.referencia_externa, 'panel', v_pago.estado, v_pago.mp_fecha_actualizacion, 'aplicado',
          'reembolso_manual_registrado');
  perform privado.registrar_auditoria('reembolso_tardio_registrado', 'orders', p_pedido::text,
    jsonb_build_object('codigo', v_pedido.codigo_publico, 'pago', v_pago.id, 'referencia', trim(p_referencia)));
  return jsonb_build_object('resultado', 'reembolsado');
end;
$$;

-- ---------------------------------------------------------------------------
-- resolver_caso_pago (9.4.5). owner activo. Cierra una anomalía con nota.
-- ---------------------------------------------------------------------------
create function public.resolver_caso_pago(p_pago uuid, p_nota text, p_referencia_reembolso text)
returns void
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_pago public.payments;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_nota is null or length(trim(p_nota)) < 5 then
    raise exception 'zm:nota_obligatoria' using errcode = 'P0001';
  end if;
  if p_referencia_reembolso is not null and trim(p_referencia_reembolso) !~ '^[0-9A-Za-z_-]{3,64}$' then
    raise exception 'zm:referencia_reembolso_invalida' using errcode = 'P0001';
  end if;
  -- Orden de bloqueo: pedido y después pago.
  perform 1 from public.orders o where o.id = (select pg.order_id from public.payments pg where pg.id = p_pago) for update;
  select * into v_pago from public.payments pg where pg.id = p_pago for update;
  if not found then
    raise exception 'zm:pago_inexistente' using errcode = 'P0001';
  end if;
  if v_pago.anomalia = 'ninguna' or v_pago.anomalia_resuelta_en is not null then
    raise exception 'zm:caso_ya_resuelto' using errcode = 'P0001';
  end if;
  update public.payments
     set anomalia_resuelta_por = v_uid, anomalia_resuelta_en = now(),
         anomalia_nota = left(coalesce(anomalia_nota, '') || ' · resuelto: ' || trim(p_nota), 1000),
         referencia_reembolso = coalesce(nullif(trim(p_referencia_reembolso), ''), referencia_reembolso)
   where id = p_pago;
  insert into public.payment_events (payment_id, mp_payment_id, origen, mp_estado, mp_fecha_actualizacion, resultado, detalle)
  values (v_pago.id, v_pago.referencia_externa, 'panel', v_pago.estado, v_pago.mp_fecha_actualizacion, 'aplicado',
          'caso_resuelto');
  perform privado.registrar_auditoria('caso_pago_resuelto', 'payments', p_pago::text,
    jsonb_build_object('anomalia', v_pago.anomalia, 'nota', trim(p_nota),
                       'referencia_reembolso', nullif(trim(p_referencia_reembolso), '')));
end;
$$;

-- ---------------------------------------------------------------------------
-- registrar_conciliacion (9.4.7). Solo service_role.
-- p_diferencias: [{"tipo": "...", "mp_payment_id": "...", "detalle": "..."}]
-- ---------------------------------------------------------------------------
create function public.registrar_conciliacion(
  p_tipo public.tipo_conciliacion, p_iniciada_en timestamptz, p_ventana_desde timestamptz, p_ventana_hasta timestamptz,
  p_pagos_revisados integer, p_diferencias jsonb, p_resultado public.resultado_conciliacion
)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  d jsonb;
begin
  if jsonb_typeof(coalesce(p_diferencias, '[]'::jsonb)) <> 'array' then
    raise exception 'zm:diferencias_invalidas' using errcode = 'P0001';
  end if;
  insert into public.mp_conciliaciones (tipo, iniciada_en, ventana_desde, ventana_hasta, pagos_revisados, diferencias, resultado)
  values (p_tipo, p_iniciada_en, p_ventana_desde, p_ventana_hasta, coalesce(p_pagos_revisados, 0),
          coalesce(p_diferencias, '[]'::jsonb), p_resultado)
  returning id into v_id;

  for d in select * from jsonb_array_elements(coalesce(p_diferencias, '[]'::jsonb)) loop
    if (d ->> 'mp_payment_id') is not null then
      insert into public.payment_events (payment_id, mp_payment_id, origen, resultado, detalle)
      values ((select pg.id from public.payments pg where pg.referencia_externa = d ->> 'mp_payment_id'),
              left(d ->> 'mp_payment_id', 64), 'conciliacion', 'anomalia', left(d ->> 'tipo', 80));
    end if;
  end loop;
  return v_id;
end;
$$;
