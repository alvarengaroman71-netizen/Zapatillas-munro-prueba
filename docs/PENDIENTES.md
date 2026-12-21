# Pendientes

## A. Datos y decisiones del cliente (Parte 2, secciones 11–12). No se inventó ninguno.
- Cuenta y proyecto de **Supabase** del cliente (o autorización para usar uno nuevo).
- Cuenta de **Vercel** y repositorio de **GitHub** donde vivirá el código nuevo (la versión publicada el 19/12 no se tocó).
- **Mercado Pago**: aplicación, credenciales de prueba y de producción, clave del webhook.
- **Número de WhatsApp** del negocio (se carga en el panel → Configuración).
- **Logo** definitivo (hoy hay un símbolo ZM provisional hecho con texto, en `components/ui/Logo.tsx`).
- **Textos legales** (privacidad, términos, garantía, envíos): el panel los guarda, pero el contenido lo debe redactar/aprobar el cliente.
- Política de envíos y costos; formas de entrega/retiro.
- Duración de reservas (por defecto 30 min web / 24 h WhatsApp, editable en el panel).
- Productos reales con su documentación de origen. Sin origen verificado no se pueden publicar (lo impide la base).
- Decisiones abiertas del documento: Sentry (11), modo binario de Mercado Pago (17, hoy **no** se activa `binary_mode`), dominio.

## B. Verificaciones en Supabase real

**Hecho el 2026-12-21 en el proyecto de prueba "Zapatillas-Munro-Prueba"** (detalle en RESULTADOS-PRUEBAS.md):
las 10 migraciones entraron sin errores; `verificar-protecciones.sql` → 0 filas; las 40 funciones privilegiadas quedaron
a nombre de `zm_privilegiado` (punto 1 confirmado); `privado.uid()` lee el usuario igual que Supabase (punto 2 confirmado
simulando el JWT); pg_cron quedó programado cada minuto (punto 5 confirmado); políticas de Storage confirmadas a nivel base.
Falta todavía: subir una foto real por la API, el enlace firmado de documentos y el inicio de sesión desde la página.

Lo que queda abierto de la lista original:
Todo lo de base de datos se probó en PostgreSQL 16 real con una imitación de Supabase (roles, `auth`, `storage`).
Falta confirmar en un Supabase real:
1. Que el usuario `postgres` de Supabase puede crear el rol `zm_privilegiado` y asignarle las funciones `SECURITY DEFINER` (la imitación reproduce sus permisos, pero hay que confirmarlo).
2. `privado.uid()` lee el mismo dato que `auth.uid()` (`request.jwt.claim(s)`); confirmar con un usuario real logueado.
3. Storage: subida de fotos, enlaces firmados de documentos (60 s) y políticas del bucket.
4. Inicio de sesión del panel, cierre de sesión y renovación de sesión en `proxy.ts`.
5. pg_cron: si está disponible, que la tarea quede programada.
6. `supabase/verificar-protecciones.sql` en la base real → 0 filas.

Mercado Pago (sin credenciales no hay sandbox):
7. Creación de preferencia, redirección, firma real del webhook (`x-signature`), lectura del pago por API.
8. Los casos de la sección de pagos en sandbox (aprobado, rechazado, vencido, tardío, reactivación, reembolso, duplicados, conciliación).
9. Estado `in_mediation` (contracargo): hoy queda como "para revisar"; confirmar el tratamiento con el cliente.

Otros:
10. Pruebas de punta a punta en navegador (Playwright) — **no escritas ni ejecutadas**.
11. CSP con *nonces* (hoy la CSP permite `'unsafe-inline'` en scripts por la hidratación de Next.js).
12. Límite de pedidos por IP: hoy es en memoria (por instancia). Para algo global hace falta un almacén compartido.
13. Tareas programadas con destino `path` + `CRON_SECRET` (se eligió así por simpleza; se puede migrar a destino `function`).
14. Prueba de restauración de backup.
15. Revisión de accesibilidad y textos con el cliente.

## C. Diferencias con el documento v1.5 (decisiones técnicas tomadas acá)
- `privado.uid()` en lugar de `auth.uid()` dentro de las funciones (evita pedir permisos sobre el esquema `auth`). Ver `docs/adr/001`.
- Funciones agregadas: `rol_panel_activo`, `registrar_notificacion_mp`, `actualizar_notificacion_mp`, `cancelar_pedido_publico`,
  `ejecutar_liberacion_reservas`, `asignar_rol_usuario`, `cambiar_estado_logistico`, `guardar_nota_pedido`, `cambiar_precio_venta`,
  `cambiar_costo`, `registrar_acceso_documento`, `privado.crear_owner_inicial`.
- Tabla `configuracion` (una fila) para que el cliente edite WhatsApp, tiempos y textos sin tocar código. Ver `docs/adr/003`.
- Valor `panel` en el origen de eventos de pago (cambios hechos a mano por el owner).
- Un producto con movimientos de stock no se puede borrar (solo archivar), para no perder la trazabilidad.
- La compra web arranca **apagada** (`compra_web_habilitada = false`) hasta probar Mercado Pago en sandbox.
