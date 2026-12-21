# ADR 002: tareas programadas

**Decisión.** Liberación de reservas con pg_cron cada minuto si existe, y además rutas `/api/jobs/*` llamadas por Vercel Schedules (destino `path`, protegidas con `CRON_SECRET` comparado en tiempo constante). Cada 15 min por el límite del plan Hobby.
**Alternativa.** Destino `function` con `@vercel/schedules` (sin URL pública ni secreto). Queda como mejora (PENDIENTES B.13).
**Consecuencia.** Todas las tareas son idempotentes; correr dos veces no cambia el resultado.
