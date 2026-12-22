-- Secciones que tienen zapatillas a la vista, para que la tienda no muestre secciones vacías.
create view public.vista_secciones with (security_invoker = true) as
select v.categoria_slug as slug, count(*)::integer as zapatillas
from public.vista_catalogo v
group by v.categoria_slug;
revoke all on public.vista_secciones from public;
grant select on public.vista_secciones to anon, authenticated, service_role;
