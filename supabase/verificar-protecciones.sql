-- Zapatillas Munro · Verificación de protecciones (Parte 1, 7.5 y 8.7.4)
-- Devuelve una fila por cada protección que falta o está deshabilitada. Sin filas = todo en orden.
-- Se ejecuta en cada despliegue (ver docs/DESPLIEGUE.md) y en las pruebas automáticas.
with
restricciones(nombre) as (values ('producto_coherencia_marca'), ('variante_stock_no_negativo')),
triggers(tabla, nombre) as (values
  ('products', 'products_validar_situacion'), ('products', 'products_auditar'), ('products', 'products_validar_borrado'), ('products', 'products_validar_publicable'),
  ('product_documents', 'product_documents_validar'), ('product_documents', 'product_documents_auditar'),
  ('audit_log', 'audit_log_inmutable'), ('audit_log', 'audit_log_sin_truncate'),
  ('stock_movements', 'stock_movements_inmutable'), ('payment_events', 'payment_events_inmutable'),
  ('mp_conciliaciones', 'mp_conciliaciones_inmutable'),
  ('documento_productos', 'documento_productos_bloquear_borrado'), ('documento_productos', 'documento_productos_inmutable')),
funciones_def as (
  select p.oid, n.nspname, p.proname, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'privado') and p.prosecdef
)
select 'falta la restricción ' || r.nombre as problema
from restricciones r
where not exists (select 1 from pg_constraint c where c.conname = r.nombre and c.convalidated)
union all
select 'falta o está deshabilitado el trigger ' || t.nombre
from triggers t
where not exists (
  select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = t.tabla and g.tgname = t.nombre and g.tgenabled <> 'D'
)
union all
select 'RLS deshabilitado en public.' || c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
union all
select 'el rol ' || r.rolname || ' puede escribir products.situacion_origen'
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role')
  and (has_column_privilege(r.oid, 'public.products', 'situacion_origen', 'UPDATE')
       or has_column_privilege(r.oid, 'public.products', 'situacion_origen', 'INSERT'))
union all
select 'el rol ' || r.rolname || ' puede modificar ' || t.tabla
from pg_roles r
cross join (values ('public.audit_log'), ('public.stock_movements'), ('public.payment_events'), ('public.documento_productos')) t(tabla)
where r.rolname in ('anon', 'authenticated', 'service_role')
  and (has_table_privilege(r.oid, t.tabla, 'UPDATE') or has_table_privilege(r.oid, t.tabla, 'DELETE'))
union all
select 'función privilegiada sin search_path fijo: ' || f.nspname || '.' || f.proname
from funciones_def f
where not exists (select 1 from unnest(coalesce(f.proconfig, '{}')) c where c like 'search_path=%')
union all
select 'función privilegiada ejecutable por ' || r.rolname || ': ' || f.nspname || '.' || f.proname
from funciones_def f cross join pg_roles r
where r.rolname in ('anon', 'public') and has_function_privilege(r.oid, f.oid, 'EXECUTE')
union all
select 'función privilegiada ejecutable por PUBLIC: ' || f.nspname || '.' || f.proname
from funciones_def f
where exists (select 1 from aclexplode(coalesce((select p.proacl from pg_proc p where p.oid = f.oid), acldefault('f', 0))) a
              where a.grantee = 0 and a.privilege_type = 'EXECUTE')
union all
select 'el bucket documentos-origen es público'
from storage.buckets b where b.id = 'documentos-origen' and b.public
union all
select 'falta el bucket documentos-origen'
where not exists (select 1 from storage.buckets b where b.id = 'documentos-origen')
union all
select 'hay una política de storage que menciona documentos-origen: ' || p.policyname
from pg_policies p
where p.schemaname = 'storage' and p.tablename = 'objects'
  and (coalesce(p.qual, '') like '%documentos-origen%' or coalesce(p.with_check, '') like '%documentos-origen%');
