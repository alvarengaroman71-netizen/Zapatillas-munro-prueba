# Zapatillas Munro

Tienda online de zapatillas urbanas con panel administrativo, pagos con Mercado Pago (Checkout Pro) y pedidos por WhatsApp.
Construida desde cero según `docs/zapatillas-munro-documento-unificado-v1.5.md`.

- **¿Sos principiante?** Empezá por [`docs/GUIA-PRINCIPIANTES.md`](docs/GUIA-PRINCIPIANTES.md).
- Despliegue técnico: [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) · Operación: [`docs/operacion.md`](docs/operacion.md)
- Manual del administrador: [`docs/manual-admin.md`](docs/manual-admin.md)
- Estado y cómo retomar: [`docs/ESTADO.md`](docs/ESTADO.md) · Pendientes: [`docs/PENDIENTES.md`](docs/PENDIENTES.md)
- Resultados de pruebas: [`docs/RESULTADOS-PRUEBAS.md`](docs/RESULTADOS-PRUEBAS.md)

## Stack
Next.js 16 (App Router) + TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage) · Mercado Pago SDK oficial · WhatsApp (`wa.me`) · Zod · Zustand · Vitest · Vercel.

## Estructura
```
app/(tienda)/        inicio, catálogo, producto/[slug], carrito, checkout, pedido/[codigo], legal/[tipo]
app/admin/           login y panel: productos, pedidos, reservas, pagos para revisar, usuarios, auditoría, configuración
app/api/             checkout, pedido-whatsapp, pedido/[codigo]/(pagar|cancelar), webhooks/mercadopago,
                     jobs/(liberar-reservas|conciliacion), carrito/validar, admin/documentos/[id]
lib/                 supabase, mercadopago (pasarela, firma, procesar, conciliacion), dinero, whatsapp, validaciones…
supabase/migrations/ 10 migraciones versionadas (tablas, RLS, triggers, funciones SECURITY DEFINER, storage, jobs)
supabase/verificar-protecciones.sql   prueba de existencia de protecciones (Parte 1, 7.5)
tests/db/            pruebas sobre PostgreSQL 16 real (origen, funciones privilegiadas, stock, pagos, permisos)
tests/unit/          pruebas unitarias (dinero, firma, procesamiento, conciliación, webhook, privacidad del código…)
proxy.ts             renueva la sesión de Supabase y protege /admin
vercel.json          tareas programadas (Vercel Schedules)
```

## Desarrollo local
```bash
npm install
cp .env.example .env.local     # completar con un proyecto Supabase de desarrollo
npm run dev
```

## Pruebas
```bash
npm run test:unit               # sin dependencias externas
npm run typecheck && npm run lint && npm run build
# Base de datos (requiere PostgreSQL 16 local en PGHOST/PGPORT, con superusuario "postgres"):
PGHOST=/tmp PGPORT=54329 npm run test:db
```
`test:db` crea una base `zm_vitest`, carga `tests/db/shim-supabase.sql` (simula roles, `auth` y `storage` de Supabase con un
"postgres" sin superusuario) y aplica todas las migraciones como lo haría Supabase.

## Principios que no se negocian
- Ningún producto se publica sin situación de origen verificada: lo impone la base (CHECK, triggers, permisos por columna, RLS).
- Costos y márgenes solo los ve el `owner`. Nunca llegan a la tienda.
- El estado de un pago se toma siempre de la API de Mercado Pago, nunca del aviso ni del navegador. Reembolsos: siempre manuales.
- Ninguna credencial lleva `NEXT_PUBLIC_`. No hay credenciales inventadas ni pagos simulados en el código.
