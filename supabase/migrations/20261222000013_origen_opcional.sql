-- Regla del papel de origen con llave de apagado (pedido de Roman, 22/12: "Sacala").
-- configuracion.exigir_origen_verificado = true deja todo como antes.
-- En false, una zapatilla 'pendiente' se puede publicar y vender; 'rechazado' nunca.
-- Volver a poner la regla: update public.configuracion set exigir_origen_verificado = true;

alter table public.configuracion add column exigir_origen_verificado boolean not null default true;

create function public.origen_publicable(p_situacion public.situacion_origen)
returns boolean
language sql stable
set search_path = ''
as $$
  select p_situacion in ('marca_verificada', 'generico_legitimo')
      or (p_situacion = 'pendiente'
          and not coalesce((select c.exigir_origen_verificado from public.configuracion c where c.id = 1), true));
$$;
revoke all on function public.origen_publicable(public.situacion_origen) from public;
grant execute on function public.origen_publicable(public.situacion_origen) to anon, authenticated, service_role, zm_privilegiado;

-- La restricción fija pasa a un trigger que consulta la llave.
alter table public.products drop constraint producto_publicable;
create function privado.validar_publicable()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.activo and not public.origen_publicable(new.situacion_origen) then
    raise exception 'zm:origen_no_verificado' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function privado.validar_publicable() from public;
revoke all on function privado.validar_publicable() from anon, authenticated, service_role;
grant create on schema privado to zm_privilegiado;
alter function privado.validar_publicable() owner to zm_privilegiado;
revoke create on schema privado from zm_privilegiado;
create trigger products_validar_publicable before insert or update on public.products
  for each row execute function privado.validar_publicable();

-- Lectura pública (RLS).
drop policy products_publicos on public.products;
create policy products_publicos on public.products for select to anon, authenticated
  using (activo and not archivado and public.origen_publicable(situacion_origen));
drop policy precios_publicos on public.product_prices;
create policy precios_publicos on public.product_prices for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and public.origen_publicable(p.situacion_origen)));
drop policy imagenes_publicas on public.product_images;
create policy imagenes_publicas on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and public.origen_publicable(p.situacion_origen)));
drop policy variantes_publicas on public.product_variants;
create policy variantes_publicas on public.product_variants for select to anon, authenticated
  using (activo and exists (select 1 from public.products p where p.id = product_id
                 and p.activo and not p.archivado and public.origen_publicable(p.situacion_origen)));

-- Catálogo público.
create or replace view public.vista_catalogo with (security_invoker = true) as
select
  p.id, p.slug, p.nombre, p.modelo, p.colorway, p.descripcion, p.destacado, p.situacion_origen,
  p.creado_en,
  b.nombre as marca, b.slug as marca_slug,
  c.nombre as categoria, c.slug as categoria_slug,
  precio.precio_venta_centavos,
  img.storage_path as imagen_principal, img.alt_text as imagen_alt,
  coalesce(st.disponible, 0)::integer as disponible_total,
  coalesce(st.talles, '{}') as talles_con_stock
from public.products p
join public.categories c on c.id = p.category_id
left join public.brands b on b.id = p.brand_id
left join lateral (
  select pp.precio_venta_centavos from public.product_prices pp
  where pp.product_id = p.id and pp.vigente_desde <= now()
  order by pp.vigente_desde desc limit 1
) precio on true
left join lateral (
  select i.storage_path, i.alt_text from public.product_images i
  where i.product_id = p.id order by i.es_principal desc, i.orden, i.creado_en limit 1
) img on true
left join lateral (
  select sum(v.stock_disponible) as disponible,
         array_agg(s.codigo order by s.orden) filter (where v.stock_disponible > 0) as talles
  from public.product_variants v join public.sizes s on s.id = v.size_id
  where v.product_id = p.id and v.activo
) st on true
where p.activo and not p.archivado and public.origen_publicable(p.situacion_origen);

-- Pedidos y reactivación de pagos tardíos usan la misma regla (mismo texto de función, solo cambia esa condición).
do $$
declare f text; def text;
begin
  foreach f in array array['public.crear_pedido_con_reserva(public.canal_pedido, jsonb, jsonb, text)', 'public.reactivar_pedido_tardio(uuid)']
  loop
    def := pg_get_functiondef(f::regprocedure);
    if position('p.situacion_origen in (''marca_verificada'', ''generico_legitimo'')' in def) = 0 then
      raise exception 'no encontré la condición de origen en %', f;
    end if;
    def := replace(def, 'p.situacion_origen in (''marca_verificada'', ''generico_legitimo'')', 'public.origen_publicable(p.situacion_origen)');
    execute def;
  end loop;
end $$;

-- El dueño puede prender o apagar la regla desde Configuración.
grant update (exigir_origen_verificado) on public.configuracion to authenticated;
