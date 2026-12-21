-- Zapatillas Munro · Migración 1: base
-- Esquemas, rol propietario de las funciones privilegiadas, tipos enumerados y privilegios por defecto.
-- Documento rector: zapatillas-munro-documento-unificado-v1.5, Parte 1, secciones 4, 7 y 8.7.

-- ---------------------------------------------------------------------------
-- Esquema privado: funciones internas, no expuesto por la API de Supabase.
-- ---------------------------------------------------------------------------
create schema if not exists privado;
revoke all on schema privado from public;
do $$ begin
  execute 'revoke all on schema privado from anon, authenticated';
exception when undefined_object then null; end $$;

-- Nadie fuera del dueño crea objetos en public ni en privado (8.7.1, regla 2).
revoke create on schema public from public;
revoke create on schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rol propietario de las funciones SECURITY DEFINER (8.7.3).
-- Sin login, sin BYPASSRLS: dentro de las funciones RLS se aplica y el rol
-- solo accede a lo que le conceden las políticas "zm_privilegiado_*".
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'zm_privilegiado') then
    create role zm_privilegiado nologin nobypassrls noinherit;
  end if;
end $$;
-- El rol que ejecuta las migraciones necesita poder asignar funciones a zm_privilegiado.
do $$
begin
  execute format('grant zm_privilegiado to %I', current_user);
exception when others then
  raise notice 'grant zm_privilegiado: %', sqlerrm;
end $$;

grant usage on schema public to zm_privilegiado;
grant usage on schema privado to zm_privilegiado;

-- Las funciones nuevas no heredan EXECUTE para PUBLIC, anon ni authenticated (8.7.1, regla 3).
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema privado revoke execute on functions from public;
do $$ begin
  execute 'alter default privileges in schema public revoke execute on functions from anon, authenticated';
  execute 'alter default privileges in schema privado revoke execute on functions from anon, authenticated, service_role';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------------
create type public.situacion_origen as enum ('pendiente', 'marca_verificada', 'generico_legitimo', 'rechazado');
create type public.tipo_documento_origen as enum ('factura', 'certificado_importador', 'autorizacion_marca', 'declaracion_origen', 'comprobante_compra', 'otro');
create type public.estado_revision as enum ('pendiente', 'aprobado', 'rechazado');
create type public.rol_panel as enum ('owner', 'ventas', 'stock');
create type public.sistema_talle as enum ('AR', 'EU', 'US');
create type public.estado_reserva as enum ('activa', 'confirmada', 'liberada');
create type public.canal_pedido as enum ('web', 'whatsapp');
create type public.estado_pedido as enum (
  'pendiente_pago', 'pendiente_confirmacion', 'pagado', 'a_coordinar', 'requiere_revision',
  'preparando', 'enviado', 'entregado', 'cancelado', 'expirado'
);
create type public.estado_pago as enum ('pendiente', 'en_proceso', 'aprobado', 'rechazado', 'cancelado', 'reembolsado', 'contracargo');
create type public.resolucion_tardia as enum ('no_aplica', 'pendiente', 'reactivado', 'reembolsado');
create type public.anomalia_pago as enum ('ninguna', 'monto_distinto', 'referencia_desconocida', 'pago_duplicado', 'estado_inconsistente');
create type public.origen_evento_pago as enum ('webhook', 'conciliacion', 'reactivacion', 'panel');
create type public.resultado_evento_pago as enum ('aplicado', 'ya_aplicado', 'obsoleto', 'no_permitido', 'anomalia');
create type public.estado_notificacion as enum ('recibida', 'procesada', 'error', 'descartada');
create type public.tipo_conciliacion as enum ('frecuente', 'completa');
create type public.resultado_conciliacion as enum ('ok', 'con_diferencias', 'error');
create type public.tipo_movimiento as enum ('ajuste', 'reserva', 'confirmacion', 'liberacion');
