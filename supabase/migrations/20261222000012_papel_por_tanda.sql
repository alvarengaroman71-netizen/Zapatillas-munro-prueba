-- Papel por tanda: un documento de origen puede cubrir a muchas zapatillas.
-- El documento se sube y se revisa una sola vez (con el mecanismo de siempre) y después
-- el dueño lo comparte con otras zapatillas. Para verificar el origen de cada zapatilla sigue
-- haciendo falta cambiar_situacion_origen, que ahora acepta un papel propio o uno compartido.

create table public.documento_productos (
  documento_id uuid not null references public.product_documents(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  agregado_por uuid not null references public.profiles(id),
  agregado_en timestamptz not null default now(),
  primary key (documento_id, product_id)
);
create index documento_productos_producto_idx on public.documento_productos(product_id);

alter table public.documento_productos enable row level security;
grant select on public.documento_productos to authenticated;
grant select, insert, update, delete on public.documento_productos to zm_privilegiado;
create policy zm_privilegiado_acceso on public.documento_productos for all to zm_privilegiado using (true) with check (true);
create policy documento_productos_owner_lectura on public.documento_productos for select to authenticated using (public.es_owner_activo());

-- Comparte un papel con varias zapatillas. Solo el dueño; el papel no puede estar rechazado.
create function public.compartir_documento_origen(p_documento uuid, p_productos uuid[])
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_estado public.estado_revision;
  v_dueno uuid;
  v_agregados integer;
begin
  v_uid := privado.exigir_rol(array['owner']::public.rol_panel[]);
  if p_productos is null or cardinality(p_productos) = 0 or cardinality(p_productos) > 500 then
    raise exception 'zm:cantidad_invalida' using errcode = 'P0001';
  end if;
  select d.estado_revision, d.product_id into v_estado, v_dueno from public.product_documents d where d.id = p_documento;
  if not found then
    raise exception 'zm:documento_inexistente' using errcode = 'P0001';
  end if;
  if v_estado = 'rechazado' then
    raise exception 'zm:documento_rechazado' using errcode = 'P0001';
  end if;
  insert into public.documento_productos (documento_id, product_id, agregado_por)
  select p_documento, p.id, v_uid
  from public.products p
  where p.id = any(p_productos) and p.id <> v_dueno
  on conflict do nothing;
  get diagnostics v_agregados = row_count;
  perform privado.registrar_auditoria('documento_compartido', 'product_documents', p_documento::text,
    jsonb_build_object('productos_agregados', v_agregados));
  return v_agregados;
end;
$$;

-- Quita una zapatilla de un papel compartido. Solo mientras el papel sigue sin revisar.
create function public.quitar_documento_compartido(p_documento uuid, p_producto uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_estado public.estado_revision;
begin
  perform privado.exigir_rol(array['owner']::public.rol_panel[]);
  select d.estado_revision into v_estado from public.product_documents d where d.id = p_documento;
  if not found then
    raise exception 'zm:documento_inexistente' using errcode = 'P0001';
  end if;
  if v_estado <> 'pendiente' then
    raise exception 'zm:documento_revisado_inmutable' using errcode = 'P0001';
  end if;
  delete from public.documento_productos where documento_id = p_documento and product_id = p_producto;
  perform privado.registrar_auditoria('documento_descompartido', 'product_documents', p_documento::text,
    jsonb_build_object('producto', p_producto));
end;
$$;

-- Un papel compartido ya revisado no se puede sacar de una zapatilla (protege lo publicado).
create function privado.bloquear_quitar_compartido()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.product_documents d where d.id = old.documento_id and d.estado_revision <> 'pendiente') then
    raise exception 'zm:documento_revisado_inmutable' using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger documento_productos_bloquear_borrado before delete on public.documento_productos
  for each row execute function privado.bloquear_quitar_compartido();
create trigger documento_productos_inmutable before update on public.documento_productos
  for each row execute function privado.bloquear_modificacion();

-- La verificación de origen acepta el papel propio o uno compartido.
create or replace function public.validar_situacion_origen()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.situacion_origen <> 'pendiente' then
      raise exception 'zm:situacion_inicial_invalida' using errcode = 'P0001';
    end if;
    new.creado_en := now();
    new.actualizado_en := now();
    return new;
  end if;

  if new.situacion_origen is distinct from old.situacion_origen then
    if coalesce(current_setting('zm.cambio_situacion', true), '') <> new.id::text then
      raise exception 'zm:situacion_solo_por_funcion' using errcode = 'P0001';
    end if;
    if not public.es_owner_activo() then
      raise exception 'zm:no_autorizado' using errcode = 'P0001';
    end if;
    if old.situacion_origen = 'rechazado' and new.situacion_origen in ('marca_verificada', 'generico_legitimo') then
      raise exception 'zm:rechazado_requiere_nueva_revision' using errcode = 'P0001';
    end if;
    if new.situacion_origen = 'marca_verificada' and not exists (
      select 1 from public.product_documents d
      where d.estado_revision = 'aprobado'
        and d.tipo in ('factura', 'certificado_importador', 'autorizacion_marca')
        and (d.product_id = new.id or exists (
          select 1 from public.documento_productos dp where dp.documento_id = d.id and dp.product_id = new.id))
    ) then
      raise exception 'zm:faltan_documentos_marca' using errcode = 'P0001';
    end if;
    if new.situacion_origen = 'generico_legitimo' and not exists (
      select 1 from public.product_documents d
      where d.estado_revision = 'aprobado'
        and d.tipo in ('declaracion_origen', 'comprobante_compra')
        and (d.product_id = new.id or exists (
          select 1 from public.documento_productos dp where dp.documento_id = d.id and dp.product_id = new.id))
    ) then
      raise exception 'zm:faltan_documentos_generico' using errcode = 'P0001';
    end if;
    if new.situacion_origen in ('pendiente', 'rechazado') then
      new.activo := false;
    end if;
  end if;

  new.creado_en := old.creado_en;
  new.actualizado_en := now();
  return new;
end;
$$;

-- Permisos y propietario, igual que el resto de las funciones privilegiadas.
revoke all on function public.compartir_documento_origen(uuid, uuid[]) from public, anon, authenticated, service_role;
revoke all on function public.quitar_documento_compartido(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function privado.bloquear_quitar_compartido() from public, anon, authenticated, service_role;
grant execute on function public.compartir_documento_origen(uuid, uuid[]) to authenticated;
grant execute on function public.quitar_documento_compartido(uuid, uuid) to authenticated;
grant create on schema public, privado to zm_privilegiado;
alter function public.compartir_documento_origen(uuid, uuid[]) owner to zm_privilegiado;
alter function public.quitar_documento_compartido(uuid, uuid) owner to zm_privilegiado;
alter function privado.bloquear_quitar_compartido() owner to zm_privilegiado;
revoke create on schema public, privado from zm_privilegiado;
