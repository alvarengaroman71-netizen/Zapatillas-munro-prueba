-- Zapatillas Munro · Migración 3: funciones auxiliares, auditoría y triggers de protección
-- Parte 1, secciones 7.2 (mecanismos 4, 5 y 11), 6.3 y 8.7.
-- Todas las funciones privilegiadas: SECURITY DEFINER, search_path = '' fijo,
-- nombres calificados, sin SQL dinámico, propietario zm_privilegiado.
-- Convención de errores: SQLSTATE P0001 con mensaje 'zm:<clave>' (el servidor lo traduce).

-- ---------------------------------------------------------------------------
-- Identidad de la sesión
-- privado.uid() devuelve el usuario del JWT de la solicitud igual que auth.uid() de Supabase
-- (lee request.jwt.claim.sub o request.jwt.claims). Se usa dentro de las funciones privilegiadas
-- para no depender de permisos sobre el esquema auth, que pertenece a Supabase (8.7.1, regla 2).
-- ---------------------------------------------------------------------------
create function privado.uid()
returns uuid
language sql stable security invoker
set search_path = ''
as $$
  select nullif(coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), ''),
    (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  ), '')::uuid
$$;
grant execute on function privado.uid() to zm_privilegiado;

-- ---------------------------------------------------------------------------
-- Auxiliares de identidad (catálogo 8.7.2)
-- ---------------------------------------------------------------------------
create function public.es_owner_activo()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = privado.uid() and p.rol = 'owner' and p.activo
  )
$$;

-- Devuelve el rol del usuario de la sesión si está activo; null en otro caso.
create function public.rol_panel_activo()
returns public.rol_panel
language sql stable security definer
set search_path = ''
as $$
  select p.rol from public.profiles p where p.id = privado.uid() and p.activo
$$;

-- Exige un rol activo de la lista; devuelve el id del usuario. Interna.
create function privado.exigir_rol(p_roles public.rol_panel[])
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid uuid := privado.uid();
  v_rol public.rol_panel;
begin
  if v_uid is null then
    raise exception 'zm:sin_sesion' using errcode = 'P0001';
  end if;
  select p.rol into v_rol from public.profiles p where p.id = v_uid and p.activo;
  if v_rol is null or not (v_rol = any (p_roles)) then
    raise exception 'zm:no_autorizado' using errcode = 'P0001';
  end if;
  return v_uid;
end;
$$;

-- Escribe en audit_log. Interna: solo la llaman otras funciones privilegiadas y triggers.
create function privado.registrar_auditoria(
  p_accion text, p_entidad text, p_entidad_id text, p_datos jsonb, p_actor text default null
)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := privado.uid();
begin
  insert into public.audit_log (usuario_id, actor, accion, entidad, entidad_id, datos)
  values (v_uid, coalesce(p_actor, case when v_uid is null then 'servicio' else 'usuario' end),
          p_accion, p_entidad, p_entidad_id, coalesce(p_datos, '{}'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Registros inmutables (audit_log, stock_movements, payment_events, mp_conciliaciones)
-- ---------------------------------------------------------------------------
create function privado.bloquear_modificacion()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  raise exception 'zm:registro_inmutable' using errcode = 'P0001',
    detail = tg_table_name;
end;
$$;

create trigger audit_log_inmutable before update or delete on public.audit_log
  for each row execute function privado.bloquear_modificacion();
create trigger audit_log_sin_truncate before truncate on public.audit_log
  for each statement execute function privado.bloquear_modificacion();
create trigger stock_movements_inmutable before update or delete on public.stock_movements
  for each row execute function privado.bloquear_modificacion();
create trigger stock_movements_sin_truncate before truncate on public.stock_movements
  for each statement execute function privado.bloquear_modificacion();
create trigger payment_events_inmutable before update or delete on public.payment_events
  for each row execute function privado.bloquear_modificacion();
create trigger mp_conciliaciones_inmutable before update or delete on public.mp_conciliaciones
  for each row execute function privado.bloquear_modificacion();

-- ---------------------------------------------------------------------------
-- Fecha de actualización
-- ---------------------------------------------------------------------------
create function privado.tocar_actualizado_en()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
create trigger profiles_actualizado before update on public.profiles for each row execute function privado.tocar_actualizado_en();
create trigger orders_actualizado before update on public.orders for each row execute function privado.tocar_actualizado_en();
create trigger reservas_actualizado before update on public.reservas for each row execute function privado.tocar_actualizado_en();
create trigger payments_actualizado before update on public.payments for each row execute function privado.tocar_actualizado_en();
create trigger configuracion_actualizado before update on public.configuracion for each row execute function privado.tocar_actualizado_en();

-- ---------------------------------------------------------------------------
-- Mecanismo 4: trigger de situación de origen en products
-- ---------------------------------------------------------------------------
create function public.validar_situacion_origen()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- (e) Todo producto nace pendiente.
    if new.situacion_origen <> 'pendiente' then
      raise exception 'zm:situacion_inicial_invalida' using errcode = 'P0001';
    end if;
    new.creado_en := now();
    new.actualizado_en := now();
    return new;
  end if;

  if new.situacion_origen is distinct from old.situacion_origen then
    -- Solo mediante cambiar_situacion_origen (marca transaccional) ...
    if coalesce(current_setting('zm.cambio_situacion', true), '') <> new.id::text then
      raise exception 'zm:situacion_solo_por_funcion' using errcode = 'P0001';
    end if;
    -- (a) ... y solo con la sesión de un owner activo.
    if not public.es_owner_activo() then
      raise exception 'zm:no_autorizado' using errcode = 'P0001';
    end if;
    -- (d) De rechazado no se pasa directo a una situación publicable.
    if old.situacion_origen = 'rechazado' and new.situacion_origen in ('marca_verificada', 'generico_legitimo') then
      raise exception 'zm:rechazado_requiere_nueva_revision' using errcode = 'P0001';
    end if;
    -- (b) Marca verificada exige documento aprobado de tipo factura, certificado o autorización.
    if new.situacion_origen = 'marca_verificada' and not exists (
      select 1 from public.product_documents d
      where d.product_id = new.id and d.estado_revision = 'aprobado'
        and d.tipo in ('factura', 'certificado_importador', 'autorizacion_marca')
    ) then
      raise exception 'zm:faltan_documentos_marca' using errcode = 'P0001';
    end if;
    -- (c) Genérico legítimo exige declaración de origen o comprobante de compra aprobado.
    if new.situacion_origen = 'generico_legitimo' and not exists (
      select 1 from public.product_documents d
      where d.product_id = new.id and d.estado_revision = 'aprobado'
        and d.tipo in ('declaracion_origen', 'comprobante_compra')
    ) then
      raise exception 'zm:faltan_documentos_generico' using errcode = 'P0001';
    end if;
    -- Al volver a pendiente o rechazado, se despublica en la misma operación.
    if new.situacion_origen in ('pendiente', 'rechazado') then
      new.activo := false;
    end if;
  end if;

  new.creado_en := old.creado_en;
  new.actualizado_en := now();
  return new;
end;
$$;
create trigger products_validar_situacion before insert or update on public.products
  for each row execute function public.validar_situacion_origen();

-- Regla 6.3: un producto con pedidos no se borra, se archiva.
create function privado.validar_borrado_producto()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.order_items oi
    join public.product_variants v on v.id = oi.variant_id
    where v.product_id = old.id
  ) then
    raise exception 'zm:producto_con_pedidos_archivar' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.stock_movements m
    join public.product_variants v on v.id = m.variant_id
    where v.product_id = old.id
  ) then
    raise exception 'zm:producto_con_movimientos_archivar' using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger products_validar_borrado before delete on public.products
  for each row execute function privado.validar_borrado_producto();

-- ---------------------------------------------------------------------------
-- Mecanismo 5: trigger de product_documents
-- ---------------------------------------------------------------------------
create function privado.validar_documento_origen()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if privado.uid() is null then
      raise exception 'zm:sin_sesion' using errcode = 'P0001';
    end if;
    if new.estado_revision <> 'pendiente' or new.revisado_por is not null or new.revisado_en is not null then
      raise exception 'zm:documento_nace_pendiente' using errcode = 'P0001';
    end if;
    if new.reemplaza_a is not null and not exists (
      select 1 from public.product_documents d where d.id = new.reemplaza_a and d.product_id = new.product_id
    ) then
      raise exception 'zm:reemplazo_invalido' using errcode = 'P0001';
    end if;
    new.subido_por := privado.uid();
    new.subido_en := now();
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- Un documento revisado no se borra (también cubre el último aprobado de un producto publicable).
    if old.estado_revision <> 'pendiente' then
      raise exception 'zm:documento_revisado_inmutable' using errcode = 'P0001';
    end if;
    return old;
  end if;

  -- UPDATE: solo la función de revisión, una única vez, y solo las columnas de revisión.
  if old.estado_revision <> 'pendiente' then
    raise exception 'zm:documento_revisado_inmutable' using errcode = 'P0001';
  end if;
  if coalesce(current_setting('zm.revision_documento', true), '') <> new.id::text then
    raise exception 'zm:documento_solo_por_funcion' using errcode = 'P0001';
  end if;
  if new.product_id is distinct from old.product_id
     or new.tipo is distinct from old.tipo
     or new.nombre_original is distinct from old.nombre_original
     or new.mime_type is distinct from old.mime_type
     or new.tamano_bytes is distinct from old.tamano_bytes
     or new.hash_sha256 is distinct from old.hash_sha256
     or new.storage_path_privado is distinct from old.storage_path_privado
     or new.subido_por is distinct from old.subido_por
     or new.subido_en is distinct from old.subido_en
     or new.reemplaza_a is distinct from old.reemplaza_a then
    raise exception 'zm:documento_inmutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger product_documents_validar before insert or update or delete on public.product_documents
  for each row execute function privado.validar_documento_origen();

-- ---------------------------------------------------------------------------
-- Mecanismo 11: auditoría automática por trigger
-- ---------------------------------------------------------------------------
create function privado.auditar_productos()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_campos text[];
begin
  if tg_op = 'INSERT' then
    perform privado.registrar_auditoria('producto_creado', 'products', new.id::text,
      jsonb_build_object('nombre', new.nombre));
    return null;
  elsif tg_op = 'DELETE' then
    perform privado.registrar_auditoria('producto_eliminado', 'products', old.id::text,
      jsonb_build_object('nombre', old.nombre));
    return null;
  end if;

  if new.situacion_origen is distinct from old.situacion_origen then
    perform privado.registrar_auditoria('situacion_origen_cambiada', 'products', new.id::text,
      jsonb_build_object(
        'nombre', new.nombre,
        'situacion_anterior', old.situacion_origen,
        'situacion_nueva', new.situacion_origen,
        'nota', nullif(current_setting('zm.nota_cambio', true), ''),
        'documentos_aprobados', coalesce((
          select jsonb_agg(d.id order by d.revisado_en)
          from public.product_documents d
          where d.product_id = new.id and d.estado_revision = 'aprobado'
        ), '[]'::jsonb)
      ));
  end if;

  select coalesce(array_agg(n.key order by n.key), '{}') into v_campos
  from jsonb_each(to_jsonb(new)) n
  where n.key not in ('actualizado_en', 'situacion_origen')
    and n.value is distinct from (to_jsonb(old) -> n.key);
  if array_length(v_campos, 1) > 0 then
    perform privado.registrar_auditoria('producto_actualizado', 'products', new.id::text,
      jsonb_build_object('nombre', new.nombre, 'campos', to_jsonb(v_campos),
                         'activo', new.activo, 'archivado', new.archivado));
  end if;
  return null;
end;
$$;
create trigger products_auditar after insert or update or delete on public.products
  for each row execute function privado.auditar_productos();

create function privado.auditar_documentos()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform privado.registrar_auditoria('documento_subido', 'product_documents', new.id::text,
      jsonb_build_object('producto', new.product_id, 'tipo', new.tipo, 'nombre', new.nombre_original,
                         'reemplaza_a', new.reemplaza_a));
  elsif tg_op = 'UPDATE' then
    perform privado.registrar_auditoria('documento_revisado', 'product_documents', new.id::text,
      jsonb_build_object('producto', new.product_id, 'resultado', new.estado_revision,
                         'nota', new.nota_revision));
  else
    perform privado.registrar_auditoria('documento_eliminado', 'product_documents', old.id::text,
      jsonb_build_object('producto', old.product_id, 'tipo', old.tipo, 'nombre', old.nombre_original));
  end if;
  return null;
end;
$$;
create trigger product_documents_auditar after insert or update or delete on public.product_documents
  for each row execute function privado.auditar_documentos();

-- Auditoría genérica: guarda qué campos cambiaron, nunca valores (evita exponer costos).
create function privado.auditar_cambio_generico()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id text;
  v_campos text[];
begin
  if tg_op = 'DELETE' then
    v_id := to_jsonb(old) ->> 'id';
    perform privado.registrar_auditoria(tg_table_name || '_eliminado', tg_table_name, v_id, '{}'::jsonb);
  elsif tg_op = 'INSERT' then
    v_id := to_jsonb(new) ->> 'id';
    perform privado.registrar_auditoria(tg_table_name || '_creado', tg_table_name, v_id,
      jsonb_build_object('producto', to_jsonb(new) ->> 'product_id'));
  else
    v_id := to_jsonb(new) ->> 'id';
    select coalesce(array_agg(n.key order by n.key), '{}') into v_campos
    from jsonb_each(to_jsonb(new)) n
    where n.key not in ('actualizado_en') and n.value is distinct from (to_jsonb(old) -> n.key);
    if array_length(v_campos, 1) > 0 then
      perform privado.registrar_auditoria(tg_table_name || '_actualizado', tg_table_name, v_id,
        jsonb_build_object('campos', to_jsonb(v_campos), 'producto', to_jsonb(new) ->> 'product_id'));
    end if;
  end if;
  return null;
end;
$$;
create trigger product_images_auditar after insert or update or delete on public.product_images
  for each row execute function privado.auditar_cambio_generico();
create trigger product_variants_auditar after insert or delete or update of activo, sku on public.product_variants
  for each row execute function privado.auditar_cambio_generico();
create trigger brands_auditar after insert or update or delete on public.brands
  for each row execute function privado.auditar_cambio_generico();
create trigger categories_auditar after insert or update or delete on public.categories
  for each row execute function privado.auditar_cambio_generico();
create trigger configuracion_auditar after update on public.configuracion
  for each row execute function privado.auditar_cambio_generico();
