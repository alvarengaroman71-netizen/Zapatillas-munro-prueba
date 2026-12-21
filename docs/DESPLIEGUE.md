# Despliegue (técnico)

Versión simple y paso a paso: `docs/GUIA-PRINCIPIANTES.md`. Acá, el detalle técnico.

## 1. Supabase (cuenta del cliente)
1. Crear proyecto (región São Paulo).
2. Aplicar migraciones en orden (`supabase/migrations/*.sql`):
   - Con CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
   - O pegando cada archivo en el SQL Editor, en orden.
3. Ejecutar `supabase/verificar-protecciones.sql`: debe devolver **0 filas**.
4. Crear el primer owner: Auth → Add user (Auto Confirm) y luego
   `select privado.crear_owner_inicial('<email>', '<nombre>');` desde el SQL Editor.
5. Verificar (pendiente, ver `docs/PENDIENTES.md`):
   - que `zm_privilegiado` quedó como propietario de las funciones `SECURITY DEFINER` y que `postgres` pudo asignarlo;
   - que el esquema `privado` **no** está en *API → Exposed schemas* (por defecto solo `public` y `graphql_public`);
   - que existen los buckets `fotos-productos` (público) y `documentos-origen` (privado) y que un enlace firmado vence;
   - que pg_cron programó `zm-liberar-reservas` (`select * from cron.job;`). Si no, la ruta programada de Vercel lo cubre cada 15 min.
6. Auth: desactivar el registro público (Authentication → Sign In / Providers → **Allow new users to sign up: off**).
   Los usuarios del panel los crea el owner desde `/admin/usuarios`.

## 2. Vercel (cuenta del cliente)
1. Importar el repositorio. Framework: Next.js. Node 26.x (o 24.x).
2. Variables de entorno (Production y Preview): ver `.env.example`.
   `SUPABASE_SERVICE_ROLE_KEY`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y `CRON_SECRET` como **Sensitive**.
3. Desplegar. Revisar *Deployment Protection* para que producción sea pública.
4. Tareas programadas: `vercel.json → schedules` (rutas protegidas con `Authorization: Bearer CRON_SECRET`).
   En Hobby el mínimo es cada 15 minutos (por eso las rutas frecuentes usan `*/15`).
   En Preview, Vercel las crea inactivas: activarlas solo si se quiere probar ahí.
5. Dominio: Settings → Domains. Actualizar `NEXT_PUBLIC_SITE_URL` y redeploy.

## 3. Mercado Pago (cuenta del cliente)
1. Crear aplicación (Checkout Pro). Usar primero **credenciales de prueba**.
2. Webhook: `https://<dominio>/api/webhooks/mercadopago`, evento *payment*. Copiar la clave secreta a `MP_WEBHOOK_SECRET`.
3. Validar en sandbox, **antes** de encender "Pago en línea" en el panel:
   aprobado, rechazado y reintento, vencido sin pago, pago tardío (aprobado después de liberar la reserva),
   reactivación con y sin stock, reembolso registrado, avisos duplicados y conciliación (`/api/jobs/conciliacion?tipo=completa`).
4. Pasar a credenciales de producción y redeploy.

## 4. En cada despliegue
- `npm run typecheck && npm run lint && npm run test:unit && npm run build`.
- Contra la base del entorno: `supabase/verificar-protecciones.sql` → 0 filas (Parte 1, 7.5).
- Los cambios de esquema solo con **nuevas** migraciones versionadas. Nunca editar a mano la base de producción.
