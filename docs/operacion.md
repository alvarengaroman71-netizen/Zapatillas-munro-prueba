# Operación

## Secretos
| Variable | Dónde | Rotación |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Sensitive) | Supabase → API → rotar JWT/keys; actualizar Vercel; redeploy. |
| `MP_ACCESS_TOKEN` | Vercel (Sensitive) | Mercado Pago → Credenciales → renovar; actualizar Vercel; redeploy. |
| `MP_WEBHOOK_SECRET` | Vercel (Sensitive) | Mercado Pago → Webhooks → regenerar clave; actualizar Vercel de inmediato (los avisos con firma vieja se rechazan con 401 y la conciliación los recupera). |
| `CRON_SECRET` | Vercel (Sensitive) | Generar otro (≥ 32 caracteres); actualizar; redeploy. |
Nunca en el repositorio, en chats ni en `NEXT_PUBLIC_*`.

## Tareas programadas
- `privado.liberar_reservas_vencidas()` cada minuto con pg_cron (si existe) y `/api/jobs/liberar-reservas` cada 15 min.
- `/api/jobs/conciliacion?tipo=frecuente` cada 15 min: reintenta avisos con error (hasta 5 intentos), sigue pagos no finales y busca pagos de pedidos recientes sin aviso.
- `/api/jobs/conciliacion?tipo=completa` diaria (04:00 ART): ventana de 7 días; detecta pagos desconocidos, cambios hechos en la consola de Mercado Pago y reembolsos registrados que Mercado Pago no muestra.
- Historial: Vercel → Schedules; resultados en `mp_conciliaciones` (pantalla Pagos para revisar).

## Monitoreo
- Errores del servidor: Vercel → Logs / Observability. Sentry es opcional (decisión 11, pendiente).
- Los logs no incluyen datos personales ni costos.
- Si la conciliación falla 3 veces seguidas, el panel lo muestra en Pagos para revisar.

## Backups
- Supabase hace backups diarios según el plan. **Pendiente:** probar una restauración antes de la entrega (Parte 2, sección 12) y documentar la fecha y el resultado acá.

## Límite de la protección (Parte 1, 7.5)
Quien administre la base con todos los privilegios puede deshabilitar triggers. Mitigación: cambios de esquema solo por
migraciones versionadas y `supabase/verificar-protecciones.sql` en cada despliegue.
