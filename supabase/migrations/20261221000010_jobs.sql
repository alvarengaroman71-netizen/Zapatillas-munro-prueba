-- Zapatillas Munro · Migración 10: job de liberación de reservas vencidas (5.4)
-- En Supabase se usa pg_cron si está disponible. Si no lo está, la ruta /api/jobs/liberar-reservas
-- (protegida con CRON_SECRET) llama a public.ejecutar_liberacion_reservas con la clave de servicio.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('zm-liberar-reservas', '* * * * *', 'select privado.liberar_reservas_vencidas()');
  else
    raise notice 'pg_cron no disponible: usar la ruta programada /api/jobs/liberar-reservas';
  end if;
exception when others then
  raise notice 'No se pudo programar pg_cron (%): usar la ruta programada /api/jobs/liberar-reservas', sqlerrm;
end $$;
