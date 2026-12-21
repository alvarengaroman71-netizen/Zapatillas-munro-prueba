# Resultados de pruebas (2026-12-21)

Entorno: PostgreSQL 16 local con imitación de Supabase (roles, auth, storage); Node v22.24.0; Next.js 16.5.3.
No incluye: Supabase real, Storage real, Mercado Pago sandbox ni pruebas en navegador (ver PENDIENTES.md).

## Resumen
- Base de datos: 68/68
- Unitarias: 52/52
- `tsc --noEmit`: sin errores · `eslint .`: sin errores · `next build`: correcto
- Prueba de humo con `next start` sin variables: páginas públicas 200, /admin redirige a login, checkout y webhook 503 (no configurados), jobs 401 sin secreto, cabeceras de seguridad presentes.

## Supabase real (proyecto de prueba, 2026-12-21)
- 10/10 migraciones aplicadas sin errores (PostgreSQL 17, sa-east-1).
- `supabase/verificar-protecciones.sql`: 0 filas.
- Asesor de seguridad de Supabase: solo el aviso "funciones SECURITY DEFINER ejecutables por usuarios registrados" en las
  16 funciones del panel; es intencional (cada una verifica el rol adentro). Ninguna es ejecutable por visitantes.
- Prueba funcional dentro de una transacción que se deshizo al final (no quedaron datos):
  publicar sin origen → bloqueado (producto_publicable); cambiar origen directo → permiso denegado; verificar sin documento → zm:faltan_documentos_marca;
  con factura aprobada → verificado, precio, costo, stock y publicado; documento revisado → no editable;
  rol stock: ajusta stock, no ve costos (0 filas), no cambia costo ni origen;
  visitante: ve 1 producto en el catálogo, no lee costos ni pedidos, no llama funciones del servidor;
  servidor: pedido por WhatsApp reserva 2 (stock 6→4), compra web rechazada por estar apagada, cancelar devuelve el stock (→6), no puede editar productos;
  Storage: owner sube a fotos-productos; nadie desde el navegador sube a documentos-origen; visitante no sube fotos.

## Base de datos (detalle)
```
 ✓ tests/db/pagos.test.ts > pago aprobado a tiempo (9.4.5) > confirma la reserva y el pedido pasa a pagado 54ms
 ✓ tests/db/pagos.test.ts > pago aprobado a tiempo (9.4.5) > decide el estado registrado, no el reloj: reserva vencida pero todavía activa se confirma 32ms
 ✓ tests/db/pagos.test.ts > pago aprobado a tiempo (9.4.5) > un pago rechazado deja el pedido pendiente y la reserva activa 33ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > el mismo aviso repetido no duplica efectos 31ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > avisos simultáneos del mismo pago se serializan: un solo efecto 60ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > un estado más viejo no pisa uno más nuevo (obsoleto) 53ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > una transición no permitida no se aplica y queda para revisión 40ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > un salto por avisos perdidos guarda el estado real, lo marca y no confirma el pedido 31ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > misma fecha y estado distinto no se aplica 36ms
 ✓ tests/db/pagos.test.ts > idempotencia y orden (9.4.3 y 9.4.4) > los eventos quedan registrados y son inmutables 36ms
 ✓ tests/db/pagos.test.ts > anomalías (9.4.5) > monto distinto, referencia desconocida, pago duplicado y pedido por WhatsApp 78ms
 ✓ tests/db/pagos.test.ts > anomalías (9.4.5) > un reembolso o contracargo sobre un pedido pagado solo se señala 32ms
 ✓ tests/db/pagos.test.ts > anomalías (9.4.5) > el owner resuelve un caso con nota; ventas no puede 30ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > un pago aprobado después de la liberación va a revisión sin tocar el stock 33ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > reactivar con stock: reserva y confirma en una transacción 35ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > reactivar sin stock: no cambia nada y queda auditado 38ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > no reactiva un pago que Mercado Pago ya muestra reembolsado ni uno verificado hace mucho 70ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > solo el owner reactiva 32ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > concurrencia: dos reactivaciones simultáneas producen un solo efecto 31ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > concurrencia: reactivar y registrar el reembolso a la vez resuelven una sola vez 60ms
 ✓ tests/db/pagos.test.ts > pagos tardíos y reactivación atómica (5.7) > concurrencia: reactivación contra la compra de la última unidad, sin sobreventa 200ms
 ✓ tests/db/pagos.test.ts > conciliación y bandeja de avisos (9.4.1 y 9.4.7) > registra la ejecución y las diferencias 6ms
 ✓ tests/db/pagos.test.ts > conciliación y bandeja de avisos (9.4.1 y 9.4.7) > los avisos con firma inválida quedan descartados 8ms
 ✓ tests/db/pagos.test.ts > conciliación y bandeja de avisos (9.4.1 y 9.4.7) > anon y authenticated no ven pagos; ventas tampoco 5ms
 ✓ tests/db/stock-pedidos.test.ts > ajustes manuales (5.2) > suman y restan disponible con motivo, nunca dejan negativo y quedan en el historial 47ms
 ✓ tests/db/stock-pedidos.test.ts > ajustes manuales (5.2) > el navegador no escribe stock directamente 29ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > reserva por 30 minutos con precios de la base y crea el pedido pendiente_pago 41ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > la misma clave de idempotencia devuelve el mismo pedido 34ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > sin stock para todos los ítems no crea nada y avisa qué talle falta 29ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > valida los datos del cliente y los ítems 32ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > concurrencia: diez clientes compran la última unidad y solo uno la obtiene 67ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > concurrencia: el mismo intento enviado en paralelo crea un solo pedido 44ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > concurrencia: pedidos cruzados sobre dos talles no se bloquean entre sí 112ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > vencida la reserva, el job expira el pedido y devuelve el stock 31ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > el cliente puede cancelar su pedido pendiente y el stock vuelve 30ms
 ✓ tests/db/stock-pedidos.test.ts > compra web y reservas (5.3 a 5.5, 9.1) > con la compra web deshabilitada no se crean pedidos web 27ms
 ✓ tests/db/stock-pedidos.test.ts > pedido por WhatsApp (9.2) > reserva 24 horas; al confirmar baja el reservado y pasa a a_coordinar 35ms
 ✓ tests/db/stock-pedidos.test.ts > pedido por WhatsApp (9.2) > cancelar libera la reserva; una reserva vencida ya no se puede confirmar 32ms
 ✓ tests/db/stock-pedidos.test.ts > pedido por WhatsApp (9.2) > concurrencia: confirmar y cancelar a la vez deja un único resultado coherente 24ms
 ✓ tests/db/stock-pedidos.test.ts > borrado de productos (6.3) > un producto con pedidos no se borra: se archiva 30ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 1. un visitante anónimo no ve productos pendientes, rechazados, inactivos ni archivados 94ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 2. anon y usuarios que no son owner no pueden cambiar situacion_origen (tabla ni función) 11ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 3. el owner no puede cambiar la situación escribiendo la tabla, ni con la función sin documentos aprobados o sin nota 31ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 4. activar un producto pendiente o rechazado falla, también con la clave de servicio y por SQL directo 28ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 5. la clave de servicio y el SQL directo no pueden cambiar la situación de origen 18ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 6. ventas y stock no pueden llamar a las funciones de aprobación ni de revisión 22ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 7. un producto rechazado no pasa directo a una situación publicable 21ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 8. no se edita ni borra un documento revisado, ni el último aprobado de un producto publicable 51ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 9. los documentos del bucket privado no son accesibles fuera del servidor 20ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 10. cada cambio exitoso queda en audit_log y el registro no se puede editar ni borrar 63ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 11. existen y están habilitadas todas las protecciones (prueba de despliegue) 7ms
 ✓ tests/db/origen.test.ts > 7.6 · bloqueo técnico de publicación > 12. un producto despublicado que estaba en un carrito no se puede reservar 61ms
 ✓ tests/db/permisos.test.ts > costos y margen: solo owner > nadie más que el owner ve product_costs 42ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > ventas lee productos y pedidos pero no edita productos ni precios 28ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > stock gestiona imágenes y talles, no precios ni costos 23ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > un usuario sin perfil o inactivo no ve nada del panel 10ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > solo el owner asigna roles y no puede quitarse el rol a sí mismo 7ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > el primer owner se crea una sola vez 8ms
 ✓ tests/db/permisos.test.ts > tabla 8.2 > solo owner edita la configuración; todos la leen 6ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > hay funciones privilegiadas para revisar 1ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 1. ninguna función SECURITY DEFINER carece de search_path fijo 2ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 2. ninguna tiene EXECUTE para PUBLIC ni anon, y solo las del catálogo para authenticated o service_role 4ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 3. anon no llama a ninguna; quien no es owner no llama a las de owner; service_role sin sesión tampoco 57ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 4. ninguna función recibe al usuario que llama como parámetro 1ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 5. no hay SQL dinámico en los cuerpos de las funciones 1ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 6. cada función que cambia estado deja su registro en la misma transacción 17ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 7. el propietario real de las funciones no omite RLS 5ms
 ✓ tests/db/funciones-privilegiadas.test.ts > 8.7.4 · funciones privilegiadas > 8. las vistas públicas no devuelven filas ni columnas ocultas 11ms
```

## Unitarias (detalle)
```
 ✓ tests/unit/mercadopago.test.ts > firma del aviso (9.4.1) > acepta una firma correcta y rechaza la ausente, alterada o de otro pago 3ms
 ✓ tests/unit/mercadopago.test.ts > procesar un pago > usa el estado de la API, nunca el del aviso, y llama a procesar_estado_pago 2ms
 ✓ tests/unit/mercadopago.test.ts > procesar un pago > un estado no mapeado no se aplica 1ms
 ✓ tests/unit/mercadopago.test.ts > procesar un pago > rechaza identificadores raros y propaga errores de la base 2ms
 ✓ tests/unit/mercadopago.test.ts > procesar un pago > convierte la respuesta de la API a centavos 1ms
 ✓ tests/unit/mercadopago.test.ts > procesar un pago > reintenta con espera creciente solo errores transitorios 5ms
 ✓ tests/unit/mercadopago.test.ts > conciliación (9.4.7) > frecuente: detecta avisos perdidos buscando por referencia y lo registra 1ms
 ✓ tests/unit/mercadopago.test.ts > conciliación (9.4.7) > completa: pagos desconocidos, cambios en consola y reembolsos no confirmados 1ms
 ✓ tests/unit/mercadopago.test.ts > conciliación (9.4.7) > si la API falla, registra la ejecución con error 1ms
 ✓ tests/unit/webhook.test.ts > webhook de Mercado Pago > con firma válida registra el aviso, consulta la API y procesa 48ms
 ✓ tests/unit/webhook.test.ts > webhook de Mercado Pago > sin firma o con firma inválida responde 401 y no procesa 4ms
 ✓ tests/unit/webhook.test.ts > webhook de Mercado Pago > si falla la consulta o la base, responde error para que Mercado Pago reintente 2ms
 ✓ tests/unit/webhook.test.ts > webhook de Mercado Pago > descarta avisos que no son de pagos 1ms
 ✓ tests/unit/utilidades.test.ts > WhatsApp > arma el mensaje con código, productos, talles, cantidades, total y contacto 2ms
 ✓ tests/unit/utilidades.test.ts > WhatsApp > crea el enlace wa.me solo con dígitos 1ms
 ✓ tests/unit/utilidades.test.ts > utilidades > crea slugs 0ms
 ✓ tests/unit/utilidades.test.ts > utilidades > reconoce el tipo real de los archivos 1ms
 ✓ tests/unit/utilidades.test.ts > utilidades > limita intentos por ventana 0ms
 ✓ tests/unit/utilidades.test.ts > utilidades > las rutas programadas exigen CRON_SECRET 39ms
 ✓ tests/unit/utilidades.test.ts > utilidades > traduce errores de la base 1ms
 ✓ tests/unit/utilidades.test.ts > utilidades > normaliza estados de Mercado Pago 0ms
 ✓ tests/unit/utilidades.test.ts > validaciones > exige consentimiento y datos válidos 8ms
 ✓ tests/unit/utilidades.test.ts > validaciones > valida el código público 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > hay archivos para revisar 2ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/carrito/page.tsx no toca costos ni documentos 1ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/catalogo/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/checkout/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/layout.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/legal/[tipo]/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/pedido/[codigo]/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/(tienda)/producto/[slug]/page.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/AccionesPedido.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/ContadorCarrito.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/Encabezado.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/FormularioCheckout.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/PieDePagina.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/SelectorTalle.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/TarjetaProducto.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > components/tienda/VistaCarrito.tsx no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > lib/tienda.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > lib/carrito.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/api/carrito/validar/route.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/api/checkout/route.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/api/pedido-whatsapp/route.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/api/pedido/[codigo]/cancelar/route.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > app/api/pedido/[codigo]/pagar/route.ts no toca costos ni documentos 0ms
 ✓ tests/unit/privacidad-codigo.test.ts > separación tienda pública / datos privados > ninguna credencial lleva el prefijo NEXT_PUBLIC_ 4ms
 ✓ tests/unit/dinero.test.ts > dinero (centavos enteros) > convierte lo que escribe una persona a centavos 2ms
 ✓ tests/unit/dinero.test.ts > dinero (centavos enteros) > convierte montos de Mercado Pago sin errores de coma flotante 1ms
 ✓ tests/unit/dinero.test.ts > dinero (centavos enteros) > formatea en pesos argentinos 1ms
 ✓ tests/unit/dinero.test.ts > dinero (centavos enteros) > calcula el margen 1ms
```
