-- Zapatillas sin precio: la vista pública muestra también los productos publicados que todavía no tienen precio.
-- El precio queda vacío (null) y la tienda muestra "Consultar precio". Nada más cambia:
-- sigue exigiendo producto activo, no archivado y con origen verificado, y los pedidos
-- (crear_pedido_con_reserva) siguen rechazando cualquier producto sin precio vigente.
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
where p.activo and not p.archivado and p.situacion_origen in ('marca_verificada', 'generico_legitimo');
