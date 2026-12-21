-- Zapatillas Munro · Migración 4: funciones del panel (etapas 1 y 5)
-- Origen (7.3), documentos (6.4), stock (5.2), precio, costo, usuarios y pedidos manuales del panel.

-- ---------------------------------------------------------------------------
-- Mecanismo 7: cambiar_situacion_origen
-- ---------------------------------------------------------------------------
create function public.cambiar_situacion_origen(
  p_producto uuid, p_nueva public.situacion_origen, p_nota text
)
returns public.situacion_origen
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_actual public.situacion_origen;
begin
  perform privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_nota is null or length(trim(p_nota)) < 5 then
    raise exception 'zm:nota_obligatoria' using errcode = 'P0001';
  end if;
  select p.situacion_origen into v_actual from public.products p where p.id = p_producto for update;
  if not found then
    raise exception 'zm:producto_inexistente' using errcode = 'P0001';
  end if;
  if v_actual = p_nueva then
    raise exception 'zm:situacion_sin_cambios' using errcode = 'P0001';
  end if;
  perform set_config('zm.cambio_situacion', p_producto::text, true);
  perform set_config('zm.nota_cambio', trim(p_nota), true);
  update public.products set situacion_origen = p_nueva where id = p_producto;
  perform set_config('zm.cambio_situacion', '', true);
  perform set_config('zm.nota_cambio', '', true);
  return p_nueva;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mecanismo 8: revisar_documento_origen
-- ---------------------------------------------------------------------------
create function public.revisar_documento_origen(
  p_documento uuid, p_resultado public.estado_revision, p_nota text
)
returns void
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_estado public.estado_revision;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_resultado not in ('aprobado', 'rechazado') then
    raise exception 'zm:resultado_invalido' using errcode = 'P0001';
  end if;
  if p_nota is null or length(trim(p_nota)) < 3 then
    raise exception 'zm:nota_obligatoria' using errcode = 'P0001';
  end if;
  select d.estado_revision into v_estado from public.product_documents d where d.id = p_documento for update;
  if not found then
    raise exception 'zm:documento_inexistente' using errcode = 'P0001';
  end if;
  if v_estado <> 'pendiente' then
    raise exception 'zm:documento_revisado_inmutable' using errcode = 'P0001';
  end if;
  perform set_config('zm.revision_documento', p_documento::text, true);
  update public.product_documents
     set estado_revision = p_resultado, revisado_por = v_uid, revisado_en = now(), nota_revision = trim(p_nota)
   where id = p_documento;
  perform set_config('zm.revision_documento', '', true);
end;
$$;

-- Registra la apertura de un documento y devuelve su ruta privada.
-- El servidor emite el enlace firmado de corta duración solo si esta función responde.
create function public.registrar_acceso_documento(p_documento uuid)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_ruta text;
  v_producto uuid;
begin
  perform privado.exigir_rol(array['owner']::public.rol_panel[]);
  select d.storage_path_privado, d.product_id into v_ruta, v_producto
  from public.product_documents d where d.id = p_documento;
  if v_ruta is null then
    raise exception 'zm:documento_inexistente' using errcode = 'P0001';
  end if;
  perform privado.registrar_auditoria('documento_abierto', 'product_documents', p_documento::text,
    jsonb_build_object('producto', v_producto));
  return v_ruta;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stock: ajuste manual (5.2). Nunca toca el reservado ni deja el disponible negativo.
-- ---------------------------------------------------------------------------
create function public.ajustar_stock(p_variante uuid, p_delta integer, p_motivo text)
returns integer
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_uid uuid;
  v_disponible integer;
  v_producto uuid;
begin
  v_uid := privado.exigir_rol(array['owner', 'stock']::public.rol_panel[]);
  if p_delta is null or p_delta = 0 or abs(p_delta) > 100000 then
    raise exception 'zm:delta_invalido' using errcode = 'P0001';
  end if;
  if p_motivo is null or length(trim(p_motivo)) < 3 then
    raise exception 'zm:motivo_obligatorio' using errcode = 'P0001';
  end if;
  select v.stock_disponible, v.product_id into v_disponible, v_producto
  from public.product_variants v where v.id = p_variante for update;
  if not found then
    raise exception 'zm:variante_inexistente' using errcode = 'P0001';
  end if;
  if v_disponible + p_delta < 0 then
    raise exception 'zm:ajuste_deja_negativo' using errcode = 'P0001';
  end if;
  update public.product_variants set stock_disponible = stock_disponible + p_delta where id = p_variante;
  insert into public.stock_movements (variant_id, tipo, delta_disponible, delta_reservado, motivo, usuario_id)
  values (p_variante, 'ajuste', p_delta, 0, trim(p_motivo), v_uid);
  perform privado.registrar_auditoria('stock_ajustado', 'product_variants', p_variante::text,
    jsonb_build_object('producto', v_producto, 'delta', p_delta, 'motivo', trim(p_motivo)));
  return v_disponible + p_delta;
end;
$$;

-- ---------------------------------------------------------------------------
-- Precio de venta y costo (historial). El costo solo lo maneja el owner.
-- ---------------------------------------------------------------------------
create function public.cambiar_precio_venta(p_producto uuid, p_precio_centavos bigint)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_precio_centavos is null or p_precio_centavos <= 0 or p_precio_centavos > 100000000000 then
    raise exception 'zm:precio_invalido' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.products p where p.id = p_producto) then
    raise exception 'zm:producto_inexistente' using errcode = 'P0001';
  end if;
  insert into public.product_prices (product_id, precio_venta_centavos, creado_por)
  values (p_producto, p_precio_centavos, v_uid);
  perform privado.registrar_auditoria('precio_cambiado', 'products', p_producto::text,
    jsonb_build_object('precio_venta_centavos', p_precio_centavos));
end;
$$;

create function public.cambiar_costo(p_producto uuid, p_costo_centavos bigint)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_costo_centavos is null or p_costo_centavos < 0 or p_costo_centavos > 100000000000 then
    raise exception 'zm:costo_invalido' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.products p where p.id = p_producto) then
    raise exception 'zm:producto_inexistente' using errcode = 'P0001';
  end if;
  insert into public.product_costs (product_id, costo_centavos, creado_por)
  values (p_producto, p_costo_centavos, v_uid);
  -- Sin el valor: la auditoría no guarda costos.
  perform privado.registrar_auditoria('costo_cambiado', 'products', p_producto::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Usuarios del panel (etapa 5). La cuenta de acceso se crea en Supabase Auth;
-- esta función le asigna (o cambia) el rol. p_perfil es el usuario destino, nunca el que llama.
-- ---------------------------------------------------------------------------
create function public.asignar_rol_usuario(p_perfil uuid, p_nombre text, p_rol public.rol_panel, p_activo boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_perfil = v_uid and (p_rol <> 'owner' or not p_activo) then
    raise exception 'zm:no_podes_quitarte_owner' using errcode = 'P0001';
  end if;
  if p_nombre is null or length(trim(p_nombre)) < 2 then
    raise exception 'zm:nombre_obligatorio' using errcode = 'P0001';
  end if;
  begin
    insert into public.profiles (id, nombre, rol, activo)
    values (p_perfil, trim(p_nombre), p_rol, p_activo)
    on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = excluded.activo;
  exception when foreign_key_violation then
    raise exception 'zm:usuario_inexistente' using errcode = 'P0001';
  end;
  perform privado.registrar_auditoria('rol_asignado', 'profiles', p_perfil::text,
    jsonb_build_object('rol', p_rol, 'activo', p_activo));
end;
$$;

-- Crea el primer owner. Solo funciona si todavía no existe ninguno.
-- Se ejecuta una vez desde el editor SQL de Supabase (ver docs/GUIA-PRINCIPIANTES.md).
-- SECURITY INVOKER: corre con los privilegios de quien la ejecuta en el editor SQL; nadie más tiene EXECUTE.
create function privado.crear_owner_inicial(p_email text, p_nombre text)
returns uuid
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.profiles p where p.rol = 'owner') then
    raise exception 'zm:ya_existe_owner' using errcode = 'P0001';
  end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'zm:usuario_inexistente' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, nombre, rol, activo) values (v_id, trim(p_nombre), 'owner', true);
  perform privado.registrar_auditoria('owner_inicial_creado', 'profiles', v_id::text, '{}'::jsonb, 'sistema');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pedidos en el panel (etapa 5): estados logísticos y notas internas.
-- ---------------------------------------------------------------------------
create function public.cambiar_estado_logistico(p_pedido uuid, p_estado public.estado_pedido)
returns void
language plpgsql volatile security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_actual public.estado_pedido;
begin
  perform privado.exigir_rol(array['owner', 'ventas']::public.rol_panel[]);
  select o.estado into v_actual from public.orders o where o.id = p_pedido for update;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  if not (
    (v_actual in ('pagado', 'a_coordinar') and p_estado = 'preparando')
    or (v_actual = 'preparando' and p_estado = 'enviado')
    or (v_actual = 'enviado' and p_estado = 'entregado')
  ) then
    raise exception 'zm:transicion_no_permitida' using errcode = 'P0001',
      detail = v_actual::text || ' -> ' || p_estado::text;
  end if;
  update public.orders set estado = p_estado where id = p_pedido;
  perform privado.registrar_auditoria('pedido_estado_cambiado', 'orders', p_pedido::text,
    jsonb_build_object('anterior', v_actual, 'nuevo', p_estado));
end;
$$;

create function public.guardar_nota_pedido(p_pedido uuid, p_nota text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform privado.exigir_rol(array['owner', 'ventas']::public.rol_panel[]);
  if p_nota is not null and length(p_nota) > 2000 then
    raise exception 'zm:nota_demasiado_larga' using errcode = 'P0001';
  end if;
  update public.orders set notas_internas = nullif(trim(p_nota), '') where id = p_pedido;
  if not found then
    raise exception 'zm:pedido_inexistente' using errcode = 'P0001';
  end if;
  perform privado.registrar_auditoria('pedido_nota_guardada', 'orders', p_pedido::text, '{}'::jsonb);
end;
$$;
