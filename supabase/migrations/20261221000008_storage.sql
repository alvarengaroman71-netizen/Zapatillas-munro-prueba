-- Zapatillas Munro · Migración 8: almacenamiento (Parte 1, 7.2 mecanismo 10, y 8.1)
-- fotos-productos: público de solo lectura; escriben owner y stock.
-- documentos-origen: privado, sin políticas para anon ni authenticated.
--   Solo se abre con un enlace firmado de corta duración que emite el servidor para un owner activo.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fotos-productos', 'fotos-productos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('documentos-origen', 'documentos-origen', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "fotos: lectura pública" on storage.objects for select to anon, authenticated
  using (bucket_id = 'fotos-productos');
create policy "fotos: alta por owner o stock" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-productos' and public.rol_panel_activo() in ('owner', 'stock'));
create policy "fotos: cambio por owner o stock" on storage.objects for update to authenticated
  using (bucket_id = 'fotos-productos' and public.rol_panel_activo() in ('owner', 'stock'))
  with check (bucket_id = 'fotos-productos' and public.rol_panel_activo() in ('owner', 'stock'));
create policy "fotos: baja por owner o stock" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-productos' and public.rol_panel_activo() in ('owner', 'stock'));
-- Intencionalmente no hay ninguna política para 'documentos-origen'.
