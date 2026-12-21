# Zapatillas Munro: Documento unificado (v1.5)

Estado: propuesta para revisión. No se inicia programación hasta la aprobación por escrito de este documento.
Alcance de esta versión: solo documentación técnica y de alcance. No se crearon archivos de aplicación ni código.

### Historial de cambios

| Versión | Cambios |
|---|---|
| 1.0 | Propuesta inicial: stack, modelo de datos, seguridad, flujos y alcance. |
| 1.1 | Descripción de productos; panel adelantado; costo, precio y margen; catálogo urbano; revisión de WhatsApp y reservas. |
| 1.2 | Origen sin afirmaciones no verificadas; panel desde la etapa 1; costos privados; estados unificados; reglas de expiración; separación de costos de desarrollo y gastos recurrentes. |
| 1.3 | Cuatro situaciones de origen con bloqueo de publicación; panel funcional en la etapa 1 sin duplicar entregables; modelo de stock disponible y reservado con operaciones atómicas; WhatsApp sin detección automática de envío. |
| 1.4 | Documentación privada de origen en el panel (etapa 1); reactivación atómica de pagos tardíos; bloqueo técnico de publicación con restricciones, triggers, permisos y auditoría. |
| 1.5 | Ver detalle abajo. |

**Cambios de la versión 1.5 respecto de la 1.4:**

*Las dos correcciones solicitadas*

1. **Seguridad de las funciones `SECURITY DEFINER`:** nueva sección 8.7 de la Parte 1. Fija las reglas obligatorias para todas las funciones privilegiadas: `search_path` explícito en la definición de cada función, nombres calificados con esquema, `EXECUTE` revocado a `PUBLIC`, `anon` y `authenticated` y concedido solo al rol necesario, identidad y autorización validadas en cada llamada con `auth.uid()` y `profiles`, mínimo privilegio, y auditoría. Incluye el catálogo de funciones con su `EXECUTE`, su autorización interna y su registro; la explicación de cómo encaja con Supabase, PostgreSQL y RLS; y las pruebas obligatorias.
2. **Pagos tardíos y reconciliación con Mercado Pago:** nueva sección 9.4 de la Parte 1 y ampliación de la 5.7. Define la verificación del estado real del pago contra la API oficial, la idempotencia en tres niveles, el orden de notificaciones y las transiciones de estado permitidas, los efectos de cada estado sobre el pedido, el registro del caso para revisión administrativa, y la reconciliación periódica. La reactivación atómica, la nueva verificación de inventario y el reembolso manual se mantienen y se refuerzan. Los reembolsos siguen siendo manuales y fuera del alcance automático.

*Cambios en otras secciones, hechos por coherencia*

- Parte 1, sección 3: estructura del repositorio con la conciliación de pagos y las funciones auxiliares.
- Parte 1, sección 4: `payments` se amplía (estado normalizado, fecha de última actualización informada por Mercado Pago, monto reembolsado, momento de la última verificación, anomalía). Tres tablas nuevas: `payment_events`, `mp_notificaciones` y `mp_conciliaciones`.
- Parte 1, secciones 5.7.1 a 5.7.4: se refuerza la verificación previa a la reactivación, la condición del paso 2, el efecto de no retener stock durante la revisión y la tabla de garantías. Los pasos de la reactivación no cambian.
- Parte 1, secciones 6.2, 7.2, 8.1, 8.2, 8.4 y 10: referencias y permisos para las tablas y pantallas nuevas.
- Parte 2, secciones 6, 8, 9, 11 y 12: se aclara que los reembolsos siguen siendo manuales, el criterio de aceptación de las etapas 1 y 4, una fila de responsabilidades, dos decisiones ajustadas (4 y 15), una decisión nueva (17) y requisitos previos técnicos adicionales.

*Texto de la versión 1.4 que se amplió (todo lo demás permanece igual):* 5.7.1 (primer párrafo), 5.7.2 (verificación previa y paso 2), 5.7.3 (pasos 1 y 5), tabla de la 5.7.4, viñeta de pagos tardíos de la 6.2, filas 7 y 8 de la tabla de la 7.2, 8.1 (se agregó una viñeta para las tablas de pagos), frase del `owner` en la 8.2, viñeta del webhook en la 8.4, frase de la sección 10, filas de las etapas 1 y 4, viñeta de reembolsos automáticos en la Parte 2 sección 6, y las decisiones 4 y 15.

*Lo que no cambió:* el stack tecnológico, los precios, los plazos y las condiciones comerciales; las reservas de 30 minutos y de 24 horas; el flujo de WhatsApp; los estados del pedido; los pasos de la reactivación atómica; el bloqueo técnico de publicación y la documentación privada de origen; y todas las funcionalidades aprobadas en las versiones anteriores.

---

# PARTE 1: ARQUITECTURA TÉCNICA

## 1. Principios de diseño

- **Propiedad del cliente:** todas las cuentas (Supabase, Vercel, Mercado Pago, dominio, WhatsApp Business) se crean a nombre del cliente o se transfieren antes de la entrega. El código se entrega en un repositorio que el cliente controla.
- **Seguridad por defecto:** RLS en todas las tablas; secretos solo en el servidor; validación en servidor de todo lo que afecte precio, stock o estado de pago.
- **Datos sensibles de negocio:** costo y margen son privados. Nunca llegan al navegador público ni a roles sin permiso.
- **Autenticidad antes que catálogo:** ningún producto se publica sin una situación de origen verificada (sección 3 de la Parte 2). La restricción se aplica en la base de datos, no solo en la interfaz.
- **Estado como fuente de verdad:** las operaciones de stock y pedidos se deciden por el estado registrado en la base, no por el reloj ni por lo que muestra el navegador.
- **Separación de responsabilidades:** catálogo, inventario, reservas, pedidos, pagos y costos son módulos independientes.
- **Mobile-first y responsive:** todas las vistas se diseñan primero para celular y se prueban en Android, iPhone y computadora.
- **Documentado:** cada módulo tiene su README, las decisiones van en `docs/adr/` y las variables de entorno en `.env.example`.

## 2. Stack tecnológico

Se mantiene el stack, sin cambios.

| Capa | Tecnología | Motivo |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript | Renderizado híbrido: SEO en catálogo y dinamismo en el panel. Rutas de servidor para lógica sensible. |
| Estilos | Tailwind CSS + componentes propios | Diseño responsive consistente e identidad visual controlada. |
| Base de datos | Supabase (Postgres) | Relacional, con RLS, transacciones y funciones para stock. |
| Autenticación | Supabase Auth | Login del panel con sesión segura y roles. |
| Almacenamiento | Supabase Storage | Fotografías en un bucket público de solo lectura. Documentación de origen en un bucket privado, con acceso por enlace firmado. |
| Pagos | Mercado Pago Checkout Pro (SDK oficial Node) | El sitio nunca maneja datos de tarjeta. Confirmación por webhook verificado. |
| Mensajería | WhatsApp (enlace `wa.me`) | Pedido por WhatsApp sin costo de API en esta etapa. |
| Validación | Zod | Mismo esquema para formularios y servidor. |
| Carrito | Zustand + `localStorage` | Sin datos sensibles en el navegador. Precios y stock se recalculan en el servidor. |
| Tests | Vitest (unitarios) + Playwright (end-to-end) | Cubren stock, reservas, pagos, costos y permisos. |
| Deploy | Vercel | Integración nativa con Next.js. El cliente es titular de la cuenta. |
| Monitoreo de errores | Sentry (opcional, pendiente) | Detección temprana de fallos. |

## 3. Estructura del repositorio (propuesta)

```
zapatillas-munro/
├── app/
│   ├── (tienda)/            inicio, catálogo, producto/[slug], carrito, checkout,
│   │                        legal/privacidad, legal/terminos
│   ├── pedido/[codigo]/     seguimiento del pedido
│   ├── admin/
│   │   ├── login/
│   │   └── (panel)/         productos, fotos, documentos de origen, precios y costos, stock (etapa 1);
│   │                        pagos para revisar (etapa 4); pedidos, reservas, usuarios, auditoría (etapa 5)
│   └── api/                 checkout, pedido por WhatsApp, webhook de Mercado Pago, conciliación de pagos (job)
├── components/              ui, tienda, admin
├── modules/                 catalogo, inventario, reservas, pedidos, pagos, costos, usuarios
├── lib/                     supabase, mercadopago, whatsapp, validaciones, seguridad
├── supabase/                migrations, policies (RLS y Storage), triggers, functions (stock, pagos tardíos y reconciliación, aprobación de origen, auxiliares de autorización; esquema `privado` para las internas), cron, seed
├── tests/                   unit, e2e
├── docs/                    este documento, adr/, manual-admin.md, operacion.md
├── middleware.ts            protección de /admin
├── .env.example
└── README.md
```

## 4. Modelo de datos

| Tabla | Campos principales | Notas |
|---|---|---|
| `brands` | id, nombre, slug | Solo marcas con situación verificada. |
| `categories` | id, nombre, slug | Lista cerrada de estilos urbanos. |
| `products` | id, brand_id (nullable), category_id, nombre, slug, modelo, colorway, descripción, situacion_origen (`pendiente` por defecto), activo, archivado, destacado, creado_en, actualizado_en | `situacion_origen` toma uno de los valores de la Parte 2, sección 3. No puede estar `activo` si no es publicable (restricción CHECK, sección 7). `archivado` reemplaza al borrado si hay pedidos. |
| `product_documents` | id, product_id, tipo (`factura`, `certificado_importador`, `autorizacion_marca`, `declaracion_origen`, `comprobante_compra`, `otro`), nombre_original, mime_type, tamano_bytes, hash_sha256, storage_path_privado, subido_por, subido_en, estado_revision (`pendiente`, `aprobado`, `rechazado`), revisado_por, revisado_en, nota_revision, reemplaza_a (nullable) | Documentación de origen. Privada, solo `owner`. Un documento revisado no se edita ni se borra. Un reemplazo es un documento nuevo que referencia al anterior. |
| `product_prices` | id, product_id, precio_venta_centavos, moneda, vigente_desde, creado_por | Historial de precios de venta. |
| `product_costs` | id, product_id, costo_centavos, moneda, vigente_desde, creado_por | **Privada.** Solo `owner`. |
| `product_images` | id, product_id, storage_path, alt_text, orden, es_principal | Fotografías públicas con texto alternativo. |
| `sizes` | id, codigo, sistema (EU/AR/US) | Catálogo de talles. |
| `product_variants` | id, product_id, size_id, sku, stock_disponible, stock_reservado, activo | Un registro por producto y talle. `CHECK (stock_disponible >= 0 AND stock_reservado >= 0)`. Único por (product_id, size_id). |
| `reservas` | id, variant_id, order_id, cantidad, estado (`activa`, `confirmada`, `liberada`), expira_en, creado_en, actualizado_en | Índice único parcial por (order_id, variant_id) entre reservas `activa` o `confirmada`. Las `liberada` se conservan como historial. El estado es la fuente de verdad. |
| `orders` | id, codigo_publico, estado, canal (`web`/`whatsapp`), total_centavos, cliente_nombre, cliente_email, cliente_telefono, notas, clave_idempotencia (única), creado_en, expira_en | Código público para seguimiento. |
| `order_items` | id, order_id, variant_id, nombre_snapshot, talle_snapshot, precio_unitario_centavos, cantidad | Snapshot de precio de venta. **Nunca incluye costo.** |
| `payments` | id, order_id (nullable si la referencia es desconocida), proveedor, referencia_externa (única), estado (`pendiente`, `en_proceso`, `aprobado`, `rechazado`, `cancelado`, `reembolsado`, `contracargo`), mp_estado_detalle, mp_fecha_actualizacion, monto_centavos, moneda, monto_reembolsado_centavos, verificado_en, es_tardio, resolucion_tardia (`no_aplica`, `pendiente`, `reactivado`, `reembolsado`), referencia_reembolso, anomalia (`ninguna`, `monto_distinto`, `referencia_desconocida`, `pago_duplicado`, `estado_inconsistente`), anomalia_nota, anomalia_resuelta_por, anomalia_resuelta_en, creado_en, actualizado_en | Idempotencia por referencia. Sin datos de tarjeta. `estado` normaliza el estado informado por Mercado Pago (sección 9.4.2). `resolucion_tardia` impide resolver dos veces un mismo pago tardío (sección 5.7). `anomalia` marca los casos que van a Pagos para revisar (sección 9.4.5). |
| `payment_events` | id, payment_id (nullable), mp_payment_id, origen (`webhook`, `conciliacion`, `reactivacion`), mp_estado, mp_fecha_actualizacion, resultado (`aplicado`, `ya_aplicado`, `obsoleto`, `no_permitido`, `anomalia`), observado_en | Historial inmutable de cada estado observado en la API de Mercado Pago y de qué se hizo con él. |
| `mp_notificaciones` | id, mp_payment_id, tipo, request_id (nullable), firma_valida, estado_proceso (`recibida`, `procesada`, `error`, `descartada`), intentos, recibida_en, procesada_en, error_resumen | Bandeja de avisos recibidos. No guarda datos de tarjeta ni datos personales del pagador. |
| `mp_conciliaciones` | id, tipo (`frecuente`, `completa`), iniciada_en, finalizada_en, ventana_desde, ventana_hasta, pagos_revisados, diferencias (jsonb con identificadores y tipo de diferencia), resultado (`ok`, `con_diferencias`, `error`) | Una fila por ejecución de la reconciliación (sección 9.4.7). |
| `stock_movements` | id, variant_id, tipo (`ajuste`, `reserva`, `confirmacion`, `liberacion`), delta_disponible, delta_reservado, motivo, referencia (id de reserva, pedido o pago), usuario_id (nullable si es del sistema), creado_en | Registro inmutable de todo movimiento de stock. |
| `profiles` | id (auth.users), nombre, rol (`owner`, `ventas`, `stock`), activo | Roles del panel. |
| `audit_log` | id, usuario_id, accion, entidad, entidad_id, datos (jsonb), creado_en | Solo admite inserciones: ningún rol de la aplicación puede editarlo ni borrarlo. Registra aprobaciones de origen, revisiones y accesos a documentos, reactivaciones, reembolsos y demás acciones administrativas. Sin valores de costo en datos visibles fuera de `owner`. |

### 4.1 Estados del pedido

| Estado | Canal | Significado |
|---|---|---|
| `pendiente_pago` | Web | Stock reservado por 30 minutos, esperando el pago. |
| `pendiente_confirmacion` | WhatsApp | Stock reservado por 24 horas, esperando que el administrador confirme. |
| `pagado` | Web | Pago aprobado y reserva confirmada. |
| `a_coordinar` | WhatsApp | Venta confirmada por el administrador. El medio de pago y la entrega se acuerdan fuera de la plataforma. |
| `requiere_revision` | Web | Pago aprobado después del vencimiento. Ver sección 5.7. El pedido permanece aquí hasta reactivarse (`pagado`) o hasta registrarse el reembolso (`cancelado`). |
| `preparando` | Ambos | En preparación. |
| `enviado` | Ambos | Despachado. |
| `entregado` | Ambos | Entregado. |
| `cancelado` | Ambos | Cancelado por el cliente o el administrador. Libera stock si la reserva estaba activa. |
| `expirado` | Ambos | Venció el plazo sin pago o sin confirmación. Libera stock. |

Los precios se guardan en centavos (enteros).

---

## 5. Stock: modelo y operaciones

### 5.1 Modelo
Cada variante (producto + talle) tiene dos cantidades:
- **Stock disponible:** unidades que pueden apartarse para una nueva venta.
- **Stock reservado:** unidades apartadas por pedidos que todavía no se confirmaron.

El stock físico de una variante equivale a disponible + reservado. Una venta confirmada sale del reservado, por lo que el stock físico baja.

### 5.2 Operaciones

| Operación | Efecto en disponible | Efecto en reservado | Movimiento registrado |
|---|---|---|---|
| Reserva | − cantidad | + cantidad | `reserva` |
| Confirmación (venta) | sin cambio | − cantidad | `confirmacion` |
| Liberación (vencimiento o cancelación) | + cantidad | − cantidad | `liberacion` |
| Reactivación de pago tardío (sección 5.7) | − cantidad | sin cambio neto (se reserva y se confirma en la misma transacción) | `reserva` y `confirmacion` |
| Ajuste manual | ± delta, nunca deja disponible en negativo | sin cambio | `ajuste` (motivo obligatorio) |

**Reglas:**
- Un ajuste manual no puede tocar unidades reservadas. Solo modifica el disponible.
- Un ajuste que dejaría el disponible en negativo se rechaza.
- Ninguna operación borra reservas activas.

### 5.3 Cuándo se descuenta el stock
- **Web:** al aprobarse el pago, la reserva pasa a `confirmada` y el reservado baja.
- **WhatsApp:** al confirmar el administrador, la reserva pasa a `confirmada` y el reservado baja. El pago se acuerda fuera de la plataforma, por eso el descuento no depende de un pago en línea.

### 5.4 Cómo se devuelve el stock
- **Vencimiento de la reserva:** un job periódico busca reservas `activa` con `expira_en` vencido y las libera.
- **Cancelación:** el cliente o el administrador cancelan. La reserva pasa a `liberada` y el disponible vuelve a subir.
- **Pago rechazado:** la reserva no se libera de inmediato. Sigue activa hasta vencer, porque el cliente puede reintentar.

### 5.5 Cómo se evitan reservas duplicadas y ventas sin stock
- **Reserva en una sola transacción:** el servidor bloquea las variantes del pedido (en orden de identificador, para evitar bloqueos cruzados), verifica el disponible, descuenta, crea las reservas y registra los movimientos. Si algo falla, nada queda aplicado.
- **Clave de idempotencia:** cada intento de checkout trae una clave única. Un reintento devuelve el pedido existente y no crea otro.
- **Índice único parcial** por (pedido, variante) entre reservas `activa` o `confirmada`: no puede haber dos reservas vigentes iguales para el mismo pedido. Las reservas `liberada` se conservan como historial.
- **Transiciones protegidas:** una reserva solo puede pasar de `activa` a `confirmada` o a `liberada`, y solo una vez. La actualización verifica que el estado siga siendo `activa`. Si no, la operación se rechaza sin efectos. La reactivación de un pago tardío no reutiliza una reserva liberada: crea una reserva nueva (sección 5.7).
- **Producto vigente:** al reservar, con las filas bloqueadas, se verifica que cada variante esté activa y que cada producto esté activo, no archivado y publicable (sección 7). Un producto que dejó de ser publicable después de entrar al carrito no se puede reservar.
- **Sin sobreventa:** si no hay disponible para todos los ítems, el pedido no se crea y el cliente ve qué talle no tiene stock.

### 5.6 Cuando dos operaciones llegan al mismo tiempo
Las operaciones sobre la misma variante se serializan con bloqueo de fila. Dos clientes que compran la última unidad: uno obtiene la reserva y el otro recibe "sin stock". Dos webhooks con el mismo pago: el primero confirma y el segundo se detecta como duplicado por referencia.

### 5.7 Pagos aprobados después del vencimiento

#### 5.7.1 Qué hace el webhook
Cuando Mercado Pago informa un pago, el servidor primero verifica su estado real contra la API oficial (sección 9.4). Si el pago resulta aprobado:
- **Si la reserva sigue `activa`** (aunque su hora haya pasado, porque el job todavía no la liberó), el pago se confirma normalmente (sección 5.3). Decide el estado registrado, no el reloj.
- **Si la reserva ya está `liberada`** (por vencimiento o cancelación) **o el pedido está `expirado`**, el pago no se confirma automáticamente. En una sola transacción el servidor bloquea el pedido, registra el pago con `es_tardio = true` y `resolucion_tardia = pendiente`, y pasa el pedido a `requiere_revision`. No toca el stock. El panel muestra una alerta con el pedido, el monto y la antigüedad.

El sistema no cancela, reembolsa ni reactiva por su cuenta un pedido en revisión. El plazo para resolverlo está pendiente de decisión del cliente (Parte 2, sección 11).

#### 5.7.2 Reactivar: operación atómica `reactivar_pedido_tardio`
La ejecuta el `owner` (quién puede hacerlo es una decisión pendiente, Parte 2, sección 11).

**Verificación previa del servidor (fuera de la transacción).** El servidor consulta a Mercado Pago el estado actual del pago por su identificador (sección 9.4.2) y repite las verificaciones: la referencia externa corresponde al pedido, el estado es aprobado, la moneda es la esperada, el monto coincide con el total del pedido y el monto reembolsado es cero. Luego aplica ese estado con `procesar_estado_pago`, de modo que `payments` refleja lo último que informó Mercado Pago y `verificado_en` queda actualizado. Si Mercado Pago ya no lo muestra aprobado (por ejemplo, porque fue reembolsado) o algo no coincide, no invoca la reactivación y el pedido sigue en revisión con el motivo registrado. Entre esta consulta y la confirmación de la transacción queda una ventana mínima que el sistema no puede cerrar; por eso el manual del administrador indica no reembolsar en Mercado Pago un pedido que se está por reactivar.

**Pasos, todos dentro de una única transacción:**
1. **Bloquear el pedido** (`FOR UPDATE`). Si su estado no es `requiere_revision`, la operación termina sin efectos y devuelve el estado actual (`ya_resuelto`). Un doble clic, un reintento o una segunda persona no producen una segunda reactivación.
2. **Bloquear el pago tardío** y exigir: `estado = aprobado`, `es_tardio = true`, `resolucion_tardia = pendiente`, `anomalia = ninguna`, `monto_reembolsado_centavos = 0`, monto igual al total del pedido y `verificado_en` dentro del plazo corto que se fije al implementar. Si algo no coincide, termina sin efectos (`pago_no_valido`).
3. **Bloquear las variantes del pedido** en orden de identificador (`FOR UPDATE`), el mismo orden que usa la reserva común, para evitar bloqueos cruzados.
4. **Verificar de nuevo, con todo bloqueado:** variante activa; producto activo, no archivado y publicable; y `stock_disponible >= cantidad` para todos los ítems.
5. **Si falta stock o algún producto ya no está disponible:** no se modifica stock, pedido ni pago. Se registra en `audit_log` el intento, con el resultado (`sin_stock` o `producto_no_disponible`) y los talles afectados. El pedido sigue en `requiere_revision`.
6. **Si todo está disponible:** por cada ítem se descuenta el disponible; se crea una reserva nueva directamente en estado `confirmada` (la reserva liberada anterior se conserva como historial); se registran los movimientos `reserva` y `confirmacion` con referencia al pago; el pedido pasa a `pagado`; el pago pasa a `resolucion_tardia = reactivado`; y se escribe la entrada de auditoría.
7. **Confirmar la transacción.** Si cualquier paso falla (error, desconexión, restricción), se revierte todo y el pedido sigue en `requiere_revision`.

El pedido conserva los precios de su `order_items`; no se recalculan.

#### 5.7.3 Sin stock: reembolso manual (`registrar_reembolso_tardio`)
El sistema no reembolsa automáticamente. Procedimiento:
1. El pedido permanece en `requiere_revision`. Si faltan unidades, el administrador puede ajustar el stock (sección 5.2) y volver a intentar la reactivación; cada intento queda auditado. Mientras está en revisión, el pedido no retiene stock: al reintentar compite como cualquier otra operación, y nunca se reactiva parcialmente (se reservan todos los ítems o ninguno).
2. Si no corresponde o no se puede reactivar, el administrador hace el reembolso desde el panel de Mercado Pago.
3. Vuelve al panel y registra el reembolso, informando la referencia de la operación en Mercado Pago (obligatoria).
4. En una transacción, el servidor bloquea el pedido y el pago; exige `requiere_revision` y `resolucion_tardia = pendiente`; guarda la referencia; pone `resolucion_tardia = reembolsado`; pasa el pedido a `cancelado`; y escribe la auditoría. No toca el stock, porque no hay una reserva activa.
5. El registro es, en primera instancia, una declaración del administrador, auditada con su usuario y fecha. La reconciliación (sección 9.4.7) contrasta después ese reembolso con el estado real en Mercado Pago, siempre que la verificación prevista en la sección 12 confirme que la API lo permite. Si Mercado Pago no lo muestra como reembolsado, la diferencia `reembolso_no_confirmado` aparece en Pagos para revisar.

#### 5.7.4 Qué garantiza cada protección

| Riesgo | Protección |
|---|---|
| Dos personas reactivan el mismo pedido al mismo tiempo, o un doble clic | Bloqueo de la fila del pedido. La segunda llamada ve un estado distinto de `requiere_revision` y termina sin efectos. |
| Reactivar y registrar un reembolso a la vez | Ambas operaciones bloquean pedido y pago. `resolucion_tardia` solo puede pasar de `pendiente` a una de las dos resoluciones, una única vez. |
| Dos operaciones se disputan las mismas unidades (por ejemplo, una compra nueva de la última unidad) | Bloqueo de las variantes. Quien obtiene primero el bloqueo reserva; la otra lee el stock ya actualizado. La verificación del paso 4 siempre ocurre después del bloqueo. |
| Bloqueos cruzados entre operaciones | Orden fijo: pedido, pago y variantes por identificador. Toda operación que toca un pedido bloquea primero el pedido. |
| Falla a mitad de camino | Transacción única: se aplica todo o nada. |
| Estados intermedios | No existe un estado "reactivando". El pedido está en `requiere_revision` hasta que la transacción confirma `pagado` o `cancelado`. |
| Reintento del webhook de Mercado Pago | `referencia_externa` única: la notificación repetida se detecta y no crea otro pago. |
| Monto que no coincide | La operación se rechaza (`pago_no_valido`) y el pedido sigue en revisión. |
| Producto despublicado mientras el pedido esperaba revisión | El paso 4 lo detecta y no reserva. |
| Webhook repetido o simultáneo del mismo pago | Idempotencia por pago (sección 9.4.3): el segundo proceso termina sin efectos. |
| Aviso atrasado o fuera de orden | Se consulta siempre el estado actual en la API y se descartan las observaciones más viejas (sección 9.4.4). |
| Reactivar un pago que Mercado Pago ya muestra reembolsado | Verificación previa contra la API y condiciones `monto_reembolsado_centavos = 0` y `verificado_en` reciente en el paso 2. |
| Notificación perdida | La reconciliación periódica la detecta (sección 9.4.7). |

### 5.8 Trazabilidad
- Todo cambio de stock genera un registro en `stock_movements`, con tipo, cantidades, referencia y usuario (o sistema).
- Los registros no se editan ni se borran.
- El dueño puede ver el historial de movimientos por variante desde la etapa 1.
- Las acciones administrativas quedan en `audit_log`. Su consulta completa está en la etapa 5.
- Las operaciones de reactivación y de registro de reembolso (sección 5.7) escriben en `audit_log` el usuario, el pedido, el pago y el resultado, incluso cuando el resultado es `sin_stock`.
- Si una operación falla a mitad de camino, la transacción se revierte completa. El stock queda como antes.

---

## 6. Panel administrativo

El panel es responsive y se usa desde Android, iPhone y computadora. La implementación se reparte en dos etapas (ver Parte 2, sección 8).

### 6.1 Etapa 1: funciones del panel
- Inicio de sesión del dueño.
- Productos: crear, editar, activar, desactivar, archivar y eliminar (con las reglas de la sección 6.3).
- Fotografías: subir, ordenar, elegir la principal y editar el texto alternativo.
- Talles: activar o desactivar por producto.
- Stock: ajustes manuales con motivo y consulta del historial de movimientos por variante.
- Precio de venta: cambio con historial.
- Costo y margen: carga del costo y visualización del margen en $ y en %. Solo `owner`.
- Documentación de origen y situación de origen de cada producto (sección 6.4 y sección 7).

### 6.2 Etapas posteriores
- Pedidos: en la etapa 3, vista mínima para confirmar o cancelar pedidos por WhatsApp. En la etapa 5, listado completo, filtros, detalle, notas y cambio de estado.
- Reservas: vista de activas, próximas a vencer y liberadas.
- Pagos para revisar (etapa 4): pagos tardíos con reactivación y registro de reembolso (sección 5.7), anomalías detectadas y resultado de la última reconciliación (sección 9.4).
- Usuarios y roles: crear usuarios y asignar roles `ventas` y `stock`. Solo `owner`.
- Auditoría: consulta completa de `audit_log` y de movimientos.

### 6.3 Reglas de eliminación
- Un producto **con pedidos** no se borra. Se archiva: deja de mostrarse en la tienda y conserva su historial.
- Un producto **sin pedidos** puede eliminarse, con confirmación previa.
- Desactivar un talle no afecta reservas activas.

### 6.4 Documentación de origen en el panel (etapa 1)

Funciones disponibles para el `owner`, desde Android, iPhone y computadora:

| Función | Detalle |
|---|---|
| Subir | Adjunta archivos PDF o imágenes a un producto, indicando el tipo: `factura`, `certificado_importador`, `autorizacion_marca`, `declaracion_origen`, `comprobante_compra` u `otro`. El sistema guarda el nombre original, el tipo de archivo, el tamaño y su huella (hash). Los formatos y el límite de tamaño exactos se fijan al implementar. |
| Consultar | Lista los documentos del producto con tipo, fecha de carga, quién lo subió, estado de revisión y quién lo revisó y cuándo. Abrir un archivo genera un enlace firmado de corta duración, después de verificar que quien lo pide es `owner` activo. Cada apertura queda en `audit_log`. |
| Revisar | El `owner` marca cada documento como `aprobado` o `rechazado`, con una nota. El sistema guarda `revisado_por` y `revisado_en`. |
| Reemplazar | Se sube un documento nuevo que referencia al anterior. El anterior se conserva. |
| Eliminar | Solo se pueden eliminar documentos que todavía no fueron revisados. Los revisados no se borran ni se editan. |
| Cambiar la situación de origen | Se hace con la función protegida de la sección 7.3. Exige documentos aprobados, una nota y deja registro de auditoría. |
| Ver el historial | La ficha del producto muestra la cronología de cargas, revisiones y cambios de situación (quién, cuándo y nota). La pantalla general de auditoría con filtros se entrega en la etapa 5. |

Reglas:
- Solo el `owner` puede ver, subir, revisar o descargar documentos. Los roles `ventas` y `stock` no tienen acceso, aunque se habiliten en la etapa 5.
- El sistema registra la revisión que hace el `owner`. **No verifica por sí mismo si un documento es auténtico ni si una marca autoriza la venta.** Esa responsabilidad es del `owner` (el cliente).
- Todo producto nuevo nace `pendiente` y bloqueado.
- Aprobar un documento no publica el producto ni cambia su situación. Cambiar la situación y activar el producto son pasos aparte, y solo funcionan si se cumplen las condiciones de la sección 7.

---

## 7. Productos, origen y publicación: bloqueo técnico

La definición de cada situación (`pendiente`, `marca_verificada`, `generico_legitimo`, `rechazado`) está en la Parte 2, sección 3. Esta sección explica cómo se hace cumplir.

### 7.1 Principio
La regla se impone por capas, de la más profunda a la más superficial: 1) la base de datos; 2) funciones protegidas del servidor; 3) la interfaz. La interfaz nunca es la única barrera.

### 7.2 Mecanismos

| # | Mecanismo | Qué impide |
|---|---|---|
| 1 | Tipo enumerado `situacion_origen` (`pendiente`, `marca_verificada`, `generico_legitimo`, `rechazado`), `NOT NULL`, valor por defecto `pendiente`. | Productos sin situación. Todo producto nuevo nace bloqueado. |
| 2 | Restricción CHECK `producto_publicable`: `activo = false OR situacion_origen IN ('marca_verificada', 'generico_legitimo')`. | Que un producto `pendiente` o `rechazado` quede activo. La base rechaza la escritura sin importar quién la envíe. |
| 3 | Restricción CHECK de coherencia con la marca: `marca_verificada` exige `brand_id`; `generico_legitimo` exige `brand_id` nulo. | Publicar como genérico un producto con marca, o como de marca uno sin marca. |
| 4 | Trigger `BEFORE INSERT OR UPDATE` en `products`. | (a) Cambiar `situacion_origen` si quien escribe no es un `owner` activo, identificado por su sesión (`auth.uid()` y `profiles`). Sin sesión (clave de servicio, editor SQL, scripts), el cambio se rechaza. (b) Pasar a `marca_verificada` sin al menos un documento aprobado de tipo `factura`, `certificado_importador` o `autorizacion_marca`. (c) Pasar a `generico_legitimo` sin al menos un documento aprobado de tipo `declaracion_origen` o `comprobante_compra`. (d) Pasar de `rechazado` directamente a una situación publicable: primero debe volver a `pendiente` (nueva revisión). (e) Insertar un producto con una situación distinta de `pendiente`. Además, al pasar a `pendiente` o `rechazado`, fija `activo = false` en la misma operación. |
| 5 | Trigger en `product_documents`. | Editar o borrar un documento revisado; insertar un documento ya aprobado; fijar `revisado_por` o `revisado_en` por otra vía que la función de revisión; borrar el último documento aprobado de un producto con situación publicable. |
| 6 | Permisos por columna. | Los roles de la API (`anon` y `authenticated`) no tienen permiso de `UPDATE` sobre `situacion_origen`. La columna solo cambia mediante la función protegida del mecanismo 7. |
| 7 | Función protegida `cambiar_situacion_origen(producto, nueva_situacion, nota)` (`SECURITY DEFINER`). | Aprobar sin ser `owner` activo; cambiar sin nota; cambiar sin dejar registro. Se invoca con la sesión del `owner`, nunca con la clave de servicio. Cumple las reglas de la sección 8.7. |
| 8 | Función protegida `revisar_documento_origen(documento, resultado, nota)`. | Aprobar o rechazar un documento sin ser `owner` activo; revisar sin dejar `revisado_por` y `revisado_en`. Cumple las reglas de la sección 8.7. |
| 9 | RLS en `products` y en las vistas públicas. | Lectura pública de productos inactivos, archivados o no publicables. |
| 10 | Políticas de Storage. | Acceso a documentos desde fuera del servidor. El bucket `documentos-origen` es privado y no tiene políticas para `anon` ni `authenticated`. Solo se abre con un enlace firmado de corta duración, que el servidor emite después de verificar al `owner`. |
| 11 | Triggers de auditoría `AFTER` sobre `products` (columna `situacion_origen`) y `product_documents`. `audit_log` admite solo `INSERT`. | Cambios sin rastro. El registro lo escribe la propia base, por lo que no puede omitirse desde el código. Ningún rol de la aplicación puede editar ni borrar el registro. |
| 12 | Verificación al reservar (sección 5.5). | Vender un producto que dejó de ser publicable después de entrar al carrito. |

### 7.3 Quién aprueba y cómo
- Solo un usuario con rol `owner` y `activo = true`. Los roles `ventas` y `stock` no pueden hacerlo, ni siquiera llamando a la API directamente.
- Procedimiento: el `owner` sube los documentos (sección 6.4); marca cada uno como aprobado con `revisar_documento_origen`; y cambia la situación del producto con `cambiar_situacion_origen`, con una nota obligatoria. Cada paso valida las condiciones y deja registro.
- Cada aprobación queda en `audit_log` con: usuario, fecha y hora, producto, situación anterior y nueva, identificadores de los documentos que la respaldan y nota.
- El sistema garantiza que la aprobación la hizo el `owner`, sobre documentos cargados y revisados. No puede juzgar si esos documentos son auténticos: esa responsabilidad es del `owner`.

### 7.4 Vías de acceso cubiertas

| Vía | Qué ocurre al intentar publicar un producto `pendiente` o `rechazado`, o cambiar su situación sin permiso |
|---|---|
| Panel | La pantalla informa el motivo. No existe un botón que salte la regla. |
| API de Supabase con la sesión de un usuario (`anon`, `owner`, `ventas`, `stock`) | Rechazado por permisos de columna, CHECK, trigger o RLS. |
| Rutas de Next.js | Validan con Zod y llaman a las funciones protegidas. No hay atajos. |
| Clave de servicio (servidor) | CHECK y triggers se aplican igual. Los cambios de situación se rechazan porque no hay sesión de `owner`. |
| SQL directo (editor, scripts, migraciones) | CHECK y triggers se aplican, salvo el límite de la sección 7.5. Los datos iniciales se cargan siempre como `pendiente`. |
| Importación o edición masiva | No está en el alcance. Si se agrega, pasará por las mismas restricciones. |

### 7.5 Límite de la protección
Un administrador de la base con todos los privilegios (propietario de las tablas o superusuario) puede deshabilitar triggers o eliminar restricciones. Como las cuentas son del cliente, esa capacidad queda en su poder. El diseño protege contra errores, usos indebidos de la API y modificaciones de datos. No protege contra quien administra la base con todos los privilegios.

Mitigaciones: los cambios de esquema se hacen solo con migraciones versionadas y revisadas; y el repositorio incluye una prueba automática que verifica, en cada despliegue, que las restricciones, los triggers y los permisos de esta sección existen y están habilitados.

### 7.6 Pruebas obligatorias (criterio de aceptación de la etapa 1)
1. Un visitante anónimo no ve productos `pendiente`, `rechazado`, inactivos ni archivados.
2. `anon` y usuarios que no son `owner` no pueden cambiar `situacion_origen` (tabla ni función).
3. El `owner` no puede cambiar la situación escribiendo directamente en la tabla, ni usando la función sin documentos aprobados o sin nota.
4. Un `INSERT` o `UPDATE` con `activo = true` sobre un producto `pendiente` o `rechazado` falla, también con la clave de servicio.
5. La clave de servicio no puede cambiar la situación de origen.
6. Los roles `ventas` y `stock` no pueden llamar a las funciones de aprobación ni de revisión.
7. Un producto `rechazado` no puede pasar directamente a `marca_verificada` ni a `generico_legitimo`.
8. No se puede editar ni borrar un documento revisado, ni borrar el último documento aprobado de un producto publicable.
9. Un archivo del bucket privado no se puede abrir sin enlace firmado, ni con un enlace vencido, ni con la sesión de un usuario que no sea `owner`.
10. Cada cambio exitoso aparece en `audit_log` con usuario, fecha y nota. Un intento de `UPDATE` o `DELETE` sobre `audit_log` falla.
11. La prueba de existencia de las protecciones (sección 7.5) pasa.
12. Un producto despublicado que estaba en un carrito no se puede reservar.

---

## 8. Seguridad y protección de datos

### 8.1 Row Level Security (RLS)
- Lectura pública solo de productos activos y publicables, sus imágenes, variantes activas y precios de venta vigentes.
- `product_costs` y `product_documents`: solo `owner`. Ninguna consulta pública.
- `orders`, `order_items`, `payments`, `reservas`, `stock_movements` y `audit_log`: sin acceso público. Solo el servidor escribe.
- Stock: solo mediante funciones del servidor. El navegador nunca escribe `stock_*`.
- `products`: lectura pública solo con `activo`, sin `archivado` y con situación publicable. La escritura de `situacion_origen` sigue la sección 7.
- Storage: el bucket de fotografías es público de solo lectura. El bucket `documentos-origen` es privado, sin políticas para `anon` ni `authenticated`, y solo se accede mediante enlaces firmados de corta duración que emite el servidor para un `owner` activo.
- `audit_log`: solo `INSERT` para los roles de la aplicación.
- `payments`, `payment_events`, `mp_notificaciones` y `mp_conciliaciones`: sin acceso público. Escribe solo el servidor mediante las funciones del catálogo de la sección 8.7. Lee solo el `owner`, desde Pagos para revisar (etapa 4).

### 8.2 Roles del panel

| Rol | Productos | Imágenes | Precio venta | Costo y margen | Stock | Pedidos | Usuarios |
|---|---|---|---|---|---|---|---|
| `owner` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `ventas` | lectura | lectura | lectura | — | lectura | ✔ | — |
| `stock` | lectura | ✔ | — | — | ✔ | lectura | — |

En la etapa 1 existe solo la cuenta `owner`. Los roles `ventas` y `stock` se habilitan en la etapa 5.

Solo el `owner` puede: ver, revisar y descargar documentos de origen; cambiar la situación de origen; y, según la propuesta pendiente de confirmación (decisión 15), reactivar pagos tardíos, registrar reembolsos y resolver casos de Pagos para revisar.

### 8.3 Secretos y credenciales
- `SUPABASE_SERVICE_ROLE_KEY`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` solo existen como variables de entorno del servidor.
- Ninguna credencial lleva el prefijo `NEXT_PUBLIC_`.
- Rotación documentada en `docs/operacion.md`.

### 8.4 Pagos
- Checkout Pro: el sitio no recibe ni almacena datos de tarjeta.
- Webhook: se valida la firma, se consulta el pago en la API de Mercado Pago y recién después se aplica el cambio de estado. El procedimiento completo, la idempotencia y la reconciliación están en la sección 9.4.
- Idempotencia: una notificación repetida no genera efectos duplicados.

### 8.5 Aplicación
- Headers de seguridad (CSP, HSTS, X-Frame-Options, Referrer-Policy).
- Rate limiting en checkout, login, pedidos por WhatsApp y webhook.
- Validación de entradas en todas las rutas.
- Sin datos personales ni de costo en logs.
- Backups: los provee Supabase. Se documenta y prueba la restauración antes de la entrega.

### 8.6 Protección de datos personales (Argentina)
- Cumplimiento de la Ley 25.326: finalidad declarada, consentimiento en el checkout, derecho de acceso y supresión.
- Políticas de privacidad y términos de uso como páginas públicas. El texto lo provee el cliente o su asesor.

### 8.7 Funciones privilegiadas (`SECURITY DEFINER`)

Algunas operaciones deben escribir tablas que quien las pide no puede tocar directamente: stock, auditoría, aprobaciones y pagos. Se implementan como funciones `SECURITY DEFINER`, que se ejecutan con los privilegios de su propietario y no con los del invocador. Por eso son el punto más sensible del sistema. Las reglas de esta sección valen para **todas** las funciones privilegiadas, incluidas las funciones de trigger y las funciones auxiliares que usan las políticas RLS. Los nombres de las funciones son provisionales.

#### 8.7.1 Reglas obligatorias

| # | Regla | Cómo se cumple |
|---|---|---|
| 1 | `search_path` seguro y explícito | Cada función fija su `search_path` en su propia definición (`SET search_path = ''`), no en la sesión. Su comportamiento no cambia según quién la llame ni según los esquemas que ese usuario pueda crear o alterar. |
| 2 | No depender de esquemas ni funciones manipulables por usuarios no confiables | Todo objeto propio se referencia con su esquema (`public.products`, `public.audit_log`), de modo que la resolución de nombres no depende del `search_path`. No se usan funciones de extensiones instaladas en esquemas donde terceros puedan escribir. `PUBLIC`, `anon` y `authenticated` no tienen permiso `CREATE` sobre `public` ni sobre `privado`. Las funciones internas, que solo llaman otras funciones, viven en el esquema `privado`, no expuesto por la API de Supabase. |
| 3 | `EXECUTE` restringido a los roles necesarios | PostgreSQL concede `EXECUTE` a `PUBLIC` por defecto, y Supabase concede además `EXECUTE` a `anon`, `authenticated` y `service_role` sobre las funciones nuevas de `public`. Cada función privilegiada ejecuta `REVOKE ALL ... FROM PUBLIC, anon, authenticated` y después `GRANT EXECUTE` solo al rol que la necesita (catálogo 8.7.2). Los privilegios por defecto del esquema se ajustan para que las funciones nuevas no los hereden. |
| 4 | Identidad y autorización validadas en cada llamada | Las funciones de administración leen la identidad de la sesión con `auth.uid()` y comprueban en `profiles` el rol y `activo = true` en cada llamada. Nunca reciben el usuario como parámetro. Sin sesión, la llamada se rechaza (por eso la clave de servicio no sirve para aprobar). El permiso `EXECUTE` por sí solo no alcanza: `authenticated` incluye a todos los usuarios con sesión, también `ventas` y `stock`. |
| 5 | Los datos críticos salen de la base | Precios, totales, estados, stock y roles se leen de la base dentro de la función. Lo que envía el llamador se valida (tipo, rango, existencia) y nunca decide montos, estados ni permisos. |
| 6 | Mínimo privilegio | `SECURITY DEFINER` solo donde hace falta; si `SECURITY INVOKER` con RLS alcanza, se usa. Cada función toca únicamente las tablas y columnas de su tarea y no usa SQL dinámico (`EXECUTE` con texto armado). El propietario de las funciones es un rol dedicado con los privilegios mínimos (8.7.3). |
| 7 | Auditoría cuando corresponde | Toda función que cambia estado escribe, en la misma transacción, en `audit_log` o en el registro específico (`stock_movements`, `payment_events`). La identidad sale de `auth.uid()`; en las funciones que invoca solo el servidor, el actor se registra como `servicio`. |
| 8 | Robustez | Bloqueos en orden fijo (pedido, pago, variantes por identificador), `lock_timeout` corto definido en la función para fallar en lugar de esperar sin fin, errores con código explícito y mensajes que no revelan datos internos. |

Los intentos rechazados por falta de autorización no quedan en `audit_log`, porque la excepción revierte la transacción de la función. El servidor los registra en los logs de la aplicación, sin datos personales, y el rate limiting de la sección 8.5 los limita.

#### 8.7.2 Catálogo de funciones privilegiadas

| Función | Etapa | `EXECUTE` solo para | Autorización interna | Registro |
|---|---|---|---|---|
| `es_owner_activo()` (auxiliar de RLS y triggers) | 1 | `authenticated` | Devuelve si `auth.uid()` es `owner` activo | No cambia estado |
| `validar_situacion_origen()` (trigger) | 1 | Ninguno (la ejecuta el trigger) | `owner` activo y documentos aprobados (sección 7.2) | Auditoría por trigger |
| `cambiar_situacion_origen` | 1 | `authenticated` | `owner` activo | `audit_log` |
| `revisar_documento_origen` | 1 | `authenticated` | `owner` activo | `audit_log` |
| `ajustar_stock` | 1 | `authenticated` | `owner` activo; el rol `stock` desde la etapa 5 | `stock_movements` y `audit_log` |
| `crear_pedido_con_reserva` | 3 | `service_role` | Sin usuario: el cliente es un visitante anónimo. Valida clave de idempotencia, stock y producto publicable | `stock_movements` |
| `confirmar_pedido_manual` y `cancelar_pedido` | 3 | `authenticated` | `owner` en la etapa 3; `owner` o `ventas` en la etapa 5 (tabla 8.2) | `stock_movements` y `audit_log` |
| `liberar_reservas_vencidas` | 3 | Solo el rol que programa el job; no expuesta por la API | Sin usuario (sistema) | `stock_movements` |
| `procesar_estado_pago` | 4 | `service_role` | Recibe datos que el servidor ya verificó contra la API de Mercado Pago y los vuelve a validar contra la base. Nunca recibe datos del cuerpo del aviso | `payment_events` y `audit_log` (actor `servicio`) |
| `reactivar_pedido_tardio` | 4 | `authenticated` | `owner` activo (decisión 15) | `stock_movements`, `payment_events` y `audit_log` |
| `registrar_reembolso_tardio` | 4 | `authenticated` | `owner` activo (decisión 15) | `payment_events` y `audit_log` |
| `resolver_caso_pago` | 4 | `authenticated` | `owner` activo (decisión 15) | `audit_log` |
| `registrar_conciliacion` | 4 | `service_role` | Sin usuario (sistema) | `mp_conciliaciones` y `payment_events` |

#### 8.7.3 Coherencia con Supabase, PostgreSQL y RLS
- **Exposición por la API:** Supabase solo publica por su API los esquemas configurados como expuestos. Las funciones que la aplicación invoca están en `public`, con `EXECUTE` restringido; las internas están en `privado`.
- **Identidad:** `auth.uid()` devuelve la identidad del JWT de la solicitud también dentro de una función `SECURITY DEFINER`, porque lee la configuración de la sesión y no el usuario de base de datos que ejecuta la función. Por eso la regla 4 es aplicable.
- **RLS dentro de una función privilegiada:** RLS se evalúa para el propietario de la función. Si el propietario es dueño de la tabla o tiene `BYPASSRLS` (es el caso del rol `postgres` en Supabase), RLS no se aplica. Por eso RLS no reemplaza los chequeos internos de la función, y los chequeos internos no reemplazan a RLS: ambos se mantienen. Se prefiere un rol propietario dedicado, sin `BYPASSRLS`, con políticas que le den acceso solo a lo necesario. Si no resulta viable en Supabase (se verifica antes de la etapa 1, sección 12), se documenta la alternativa con propietario `postgres` y chequeos internos estrictos como control compensatorio.
- **Clave de servicio:** `service_role` omite RLS. Por eso nunca llega al navegador (sección 8.3) y solo puede ejecutar las funciones de servidor del catálogo.
- **Vistas públicas:** se definen con `security_invoker = true` (si la versión de PostgreSQL lo permite) o exponen solo columnas públicas, para que no eludan RLS.
- **Funciones de trigger y auxiliares de RLS:** también son `SECURITY DEFINER` y siguen estas reglas. A las de trigger se les revoca `EXECUTE`. Las políticas que necesitan consultar `profiles` lo hacen mediante `es_owner_activo()`, para evitar políticas recursivas.
- **Lo que no cubre:** un administrador de la base con todos los privilegios (sección 7.5).

#### 8.7.4 Pruebas obligatorias
Se ejecutan en cada etapa que agrega funciones privilegiadas (1, 3 y 4) y en cada despliegue.
1. Ninguna función `SECURITY DEFINER` carece de `search_path` fijo (consulta al catálogo de PostgreSQL).
2. Ninguna función privilegiada tiene `EXECUTE` para `PUBLIC` ni `anon`, y solo las del catálogo lo tienen para `authenticated` o `service_role`.
3. `anon` no puede llamar a ninguna función privilegiada. Un usuario `authenticated` que no es `owner` no puede llamar a las funciones de `owner`. `service_role` sin sesión de usuario no puede llamar a las funciones que exigen `owner`.
4. Ninguna función recibe un usuario como parámetro (revisión automática de las firmas).
5. No hay SQL dinámico en los cuerpos de las funciones (revisión automática).
6. Cada función que cambia estado deja su registro en la misma transacción.
7. Las funciones no omiten RLS más allá de lo diseñado: se prueba con el rol propietario real.
8. Las vistas públicas no devuelven filas ni columnas que RLS o los permisos ocultan.

---

## 9. Flujos de pedido

### 9.1 Compra web
1. El cliente arma el carrito.
2. El servidor valida precios y stock. Reserva por 30 minutos y crea el pedido `pendiente_pago`.
3. Se crea la preferencia de Mercado Pago con precios de la base de datos.
4. Redirección al checkout oficial.
5. Según el resultado:

| Situación | Resultado |
|---|---|
| Pago aprobado dentro de los 30 minutos | Reserva `confirmada`, pedido `pagado`. |
| Pago rechazado | El pedido sigue `pendiente_pago`. La reserva sigue activa. El cliente puede reintentar desde su enlace de seguimiento hasta que venza. |
| El cliente cancela antes de pagar | Pedido `cancelado`, reserva `liberada`. |
| Vencen los 30 minutos sin pago | Pedido `expirado`, reserva `liberada`. |
| Pago aprobado después de la liberación | Pedido `requiere_revision` (sección 5.7). |

### 9.2 Pedido por WhatsApp (sin detección automática)

**El sistema no puede saber si el cliente envió el mensaje.** Un enlace `wa.me` abre WhatsApp con el texto prearmado, pero no informa si el usuario lo envió, ni si el destinatario lo recibió. Esta versión del sistema no intenta detectarlo.

Flujo:
1. El cliente arma el carrito y completa nombre y teléfono.
2. El servidor valida stock, reserva por 24 horas y crea el pedido `pendiente_confirmacion` con código público.
3. El sitio abre WhatsApp con el mensaje prearmado: código, productos, talles, cantidades, total y datos de contacto.
4. El pedido queda en el panel como `pendiente_confirmacion`, con el tiempo restante visible.
5. El administrador escribe al cliente por WhatsApp y decide:

| Acción del administrador | Resultado |
|---|---|
| Confirmar la venta | Reserva `confirmada`, stock reservado baja, pedido `a_coordinar`. |
| Cancelar | Pedido `cancelado`, reserva `liberada`, disponible sube. |
| No hacer nada | Pasadas las 24 horas, un job marca el pedido `expirado` y libera la reserva. |

Opcional (pendiente de decisión): un botón manual "el cliente nos escribió" que el administrador marca. Sirve como recordatorio interno. No es una confirmación automática.

El pedido por WhatsApp sigue las mismas reglas de reserva, control de duplicados y auditoría que la compra web.

### 9.3 Gestión de stock fuera de pedidos
- Ajustes manuales con motivo obligatorio, según la sección 5.2.
- El stock nunca se modifica desde el navegador sin pasar por el servidor.

### 9.4 Verificación, idempotencia y reconciliación de pagos con Mercado Pago

**Principio.** La notificación (webhook) es solo un aviso: dice que algo cambió, no qué cambió. El estado de un pago se toma siempre de la API oficial de Mercado Pago, con el token del servidor (`MP_ACCESS_TOKEN`). Ninguna decisión se toma con los datos del cuerpo del aviso, del navegador ni de la página a la que vuelve el cliente después de pagar. Esa página solo muestra el estado actual del pedido; no confirma pagos. Los reembolsos son siempre manuales.

Los detalles de la API (rutas, campos, estados) son los que informa la documentación oficial de Mercado Pago y se verifican antes de la etapa 4 (sección 12). Si difieren, se ajusta esta sección.

#### 9.4.1 Recepción del aviso
1. **Validar la firma** del aviso con `MP_WEBHOOK_SECRET`, según el procedimiento de la documentación oficial vigente. Con firma ausente o inválida se rechaza (error 4xx), no se procesa y se registra el hecho sin datos personales.
2. **Registrar el aviso** en `mp_notificaciones` (identificador del pago, tipo, identificador de solicitud si existe, momento de recepción). Si no se puede registrar, se responde error para que Mercado Pago reintente.
3. **Procesar** según las secciones 9.4.2 a 9.4.5. Se responde éxito solo cuando el procesamiento terminó: aplicado, ignorado por idempotencia o registrado como caso de revisión.
4. **Si falla** la consulta a Mercado Pago o el procesamiento, el aviso queda en `error` con su contador de intentos y se responde error. La reconciliación lo reintenta (sección 9.4.7). Pasado el límite de intentos, queda para revisión del `owner`.

#### 9.4.2 Consulta y verificación del estado real
El servidor consulta el pago por su identificador en la API oficial, con tiempo límite y reintentos con espera creciente, respetando los límites de uso. Con la respuesta verifica:

| Verificación | Regla |
|---|---|
| Pedido | La referencia externa del pago coincide con el código público de un pedido. La preferencia se crea con ese código, así que el vínculo lo fija el sistema y no el pagador. Si no existe, el caso es `referencia_desconocida`. |
| Monto | El monto informado, convertido a centavos con aritmética entera, es igual al total del pedido. Si no, `monto_distinto`. |
| Moneda | Es la esperada (pesos argentinos). |
| Reembolsos | Se guarda el monto reembolsado informado. |
| Última actualización | Se guarda la fecha de última actualización informada por Mercado Pago (`mp_fecha_actualizacion`); se usa para ordenar (9.4.4). |
| Cuenta | La consulta con el token del servidor solo devuelve pagos de la cuenta del cliente. |

El estado informado se normaliza a `payments.estado`: `pendiente`, `en_proceso`, `aprobado`, `rechazado`, `cancelado`, `reembolsado` o `contracargo`. La correspondencia exacta con los estados de Mercado Pago se confirma en la documentación oficial antes de implementar.

#### 9.4.3 No procesar dos veces el mismo pago o aviso

| Nivel | Mecanismo | Efecto |
|---|---|---|
| Aviso | `mp_notificaciones` registra cada aviso. Recibir varios avisos del mismo pago es normal. | Trazabilidad. Los avisos no definen efectos. |
| Pago | `payments.referencia_externa` es única. El proceso toma o crea el pago con `INSERT ... ON CONFLICT` y lo bloquea (`FOR UPDATE`). | Dos avisos simultáneos del mismo pago se serializan. El segundo ve el estado ya aplicado y termina sin efectos (`ya_aplicado`). |
| Pedido | Bloqueo de la fila del pedido, estado del pedido y `resolucion_tardia`. | Un pedido no se confirma, reactiva ni cancela dos veces. |
| Efecto | Cada efecto se calcula a partir de la transición del pago (estado anterior a estado nuevo), no a partir del aviso. | Repetir la misma transición no produce nada. |

El orden de bloqueo es siempre el mismo: pedido, pago y variantes por identificador (sección 5.7.4). Dos pagos aprobados distintos para un mismo pedido no se procesan como una segunda confirmación: el segundo se registra como `pago_duplicado` (9.4.5).

#### 9.4.4 Avisos y cambios de estado fuera de orden
1. **Se consulta siempre el estado actual.** Un aviso atrasado (por ejemplo, "pendiente") no puede pisar un estado más nuevo, porque se lee el estado vigente en la API, no el del aviso.
2. **Se compara la fecha de última actualización.** Si lo consultado es más viejo que lo guardado, se registra en `payment_events` como `obsoleto` y no se aplica. Si la fecha y el estado son iguales, es `ya_aplicado`. Si la fecha es igual pero el estado difiere, no se aplica y queda para la reconciliación.
3. **Solo se aplican transiciones permitidas** (a confirmar con la documentación de Mercado Pago; si admitiera otras, se amplía antes de implementar):
   - `pendiente` a `en_proceso`, `aprobado`, `rechazado` o `cancelado`.
   - `en_proceso` a `aprobado`, `rechazado` o `cancelado`.
   - `aprobado` a `reembolsado` o `contracargo`.
   - `rechazado`, `cancelado`, `reembolsado` y `contracargo` son finales.
4. **Una transición no permitida no se aplica.** Por ejemplo, de `aprobado` a `pendiente`. Se registra el estado observado en `payment_events` como `no_permitido` y el pago queda marcado `estado_inconsistente` para revisión.
5. **Saltos por avisos perdidos.** Si se observa un estado posterior sin haber visto los intermedios (por ejemplo, `reembolsado` sin haber procesado `aprobado`), se guarda el estado real y se marca `estado_inconsistente`. Solo la transición hacia `aprobado` puede generar efectos sobre un pedido; los estados finales nunca confirman ni reactivan pedidos.

#### 9.4.5 Efectos sobre el pedido y casos para revisión

| Situación | Efecto |
|---|---|
| `aprobado`, reserva `activa`, pedido `pendiente_pago`, monto correcto | Confirmar la reserva y pasar el pedido a `pagado` (sección 5.3). |
| `aprobado`, reserva `liberada` o pedido `expirado` o `cancelado` | Pago tardío: el pedido pasa a `requiere_revision` y el pago queda `es_tardio` (sección 5.7). |
| `aprobado` con monto distinto al total | Anomalía `monto_distinto`. El pedido no cambia. |
| `aprobado` con referencia que no corresponde a ningún pedido | Anomalía `referencia_desconocida`. No hay pedido que modificar. |
| `aprobado` para un pedido que ya tiene otro pago aprobado | Anomalía `pago_duplicado`. El pedido no cambia. |
| `aprobado` sobre un pedido en un estado que no admite pagos (por ejemplo, un pedido por WhatsApp) | Anomalía `estado_inconsistente`. El pedido no cambia. |
| `rechazado` o `cancelado` | Se registra. El pedido sigue como indica la sección 9.1: la reserva continúa activa hasta vencer y el cliente puede reintentar. |
| `pendiente` o `en_proceso` | Se registra. **La reserva no se extiende**: las reglas de 30 minutos y 24 horas no cambian. Si el pago se aprueba después del vencimiento, entra por el caso de pago tardío. |
| `reembolsado` o `contracargo` sobre un pago que estaba `aprobado` | Se registra. El pedido y el stock no se modifican en esta versión. Si el pedido sigue `pagado`, el pago queda marcado `estado_inconsistente` para revisión del `owner`. |

**Registro del caso para revisión administrativa.** Cada pago tardío o con anomalía aparece en la pantalla **Pagos para revisar** (etapa 4), solo para el `owner`. El caso muestra: pedido, identificador del pago en Mercado Pago, monto, fecha de aprobación, tiempo transcurrido desde el vencimiento de la reserva, motivo (tardío o tipo de anomalía), resultado del último intento de reactivación (por ejemplo, `sin_stock` con los talles faltantes) y las acciones disponibles. Las acciones son: reactivar (pagos tardíos, sección 5.7.2), registrar el reembolso manual (sección 5.7.3) o, en las anomalías, resolver el caso con `resolver_caso_pago`, indicando una nota y, si hubo reembolso, la referencia de Mercado Pago. Todo queda en `payment_events` y `audit_log`.

#### 9.4.6 Si el inventario ya no está disponible
El procedimiento completo está en las secciones 5.7.2 y 5.7.3. En resumen:
- La reactivación bloquea las variantes y vuelve a leer el stock antes de decidir. No usa el carrito ni la reserva anterior.
- Si falta una sola unidad de cualquier ítem, no se reserva nada y el pedido sigue en `requiere_revision`. Nunca se reactiva parcialmente.
- El pedido en revisión no retiene stock.
- El `owner` puede ajustar el stock y reintentar, o hacer el reembolso manual desde Mercado Pago y registrarlo. El sistema no reembolsa.

#### 9.4.7 Reconciliación periódica
**Propósito:** detectar avisos perdidos, atrasados o fuera de orden, pagos que el sistema no conoce y estados internos que difieren de los reales.

**Mecanismo:** un job programado (el mecanismo y su frecuencia se definen en la etapa 4, dentro de los límites de la API y del plan del cliente; sección 12) con dos pasadas:
- **Frecuente:** pagos internos que no están en un estado final (`pendiente`, `en_proceso`) y pedidos `pendiente_pago`, `expirado` o `requiere_revision` recientes. Consulta cada pago por identificador y, para los pedidos sin pago registrado, busca en la API por referencia externa.
- **Completa:** una ventana de días reciente (su largo se fija al implementar). Compara los pagos aprobados que informa Mercado Pago contra `payments`, y los pagos internos `aprobado` contra Mercado Pago, para detectar reembolsos o contracargos hechos desde la consola de Mercado Pago, y reembolsos registrados en el panel que Mercado Pago no muestra (`reembolso_no_confirmado`).

**Una sola vía de cambio.** La reconciliación aplica los estados con la misma función que el webhook (`procesar_estado_pago`), con las mismas verificaciones, la misma idempotencia y las mismas reglas de orden. No existe un camino especial que pueda saltarse controles.

**Resultado.** Cada ejecución se guarda en `mp_conciliaciones` con la ventana, la cantidad de pagos revisados, las diferencias y el resultado (`ok`, `con_diferencias` o `error`). Las diferencias que son solo un estado atrasado se aplican como cualquier aviso. Las que requieren una decisión (anomalías, transiciones no permitidas, reembolsos no confirmados) van a Pagos para revisar.

**Lo que no hace.** No reembolsa, no cancela pedidos y no reserva ni libera stock por su cuenta. La única consecuencia sobre el stock es la normal: confirmar una reserva que seguía activa cuando encuentra un pago aprobado que el webhook no había procesado.

**Fallos.** Si la API no está disponible o se superan los límites, la ejecución queda en `error`, se reintenta con espera creciente y, si los fallos se repiten, el panel muestra un aviso al `owner`. El correo electrónico no es parte del alcance (Parte 2, sección 6).

---

## 10. Entornos y despliegue

| Entorno | Propósito |
|---|---|
| Local | Desarrollo con Supabase local (CLI). |
| Preview (Vercel) | Revisión por el cliente antes de publicar. |
| Producción (Vercel) | Tienda pública con Mercado Pago en modo productivo. |

- Pruebas con credenciales de sandbox de Mercado Pago. La compra web se habilita en producción solo después de validar el flujo completo de pago, incluidos rechazo, expiración, pago tardío, notificaciones duplicadas o fuera de orden y reconciliación.
- Migraciones versionadas. Ningún cambio manual en la base de producción.
- Cada cambio pasa por preview antes de llegar a producción.

## 11. Accesibilidad y rendimiento

- Diseño mobile-first, probado en Android, iPhone, tablets y escritorio.
- Contraste conforme a WCAG AA en la paleta negro, blanco y grises.
- Imágenes optimizadas, con tamaños responsivos y texto alternativo.
- Meta: Core Web Vitals en verde en móvil.

## 12. Mantenimiento y ampliaciones

- Módulos desacoplados: agregar un medio de pago o un canal no requiere tocar catálogo ni stock.
- Migraciones y tests permiten cambios seguros.
- Documentación de operación para que otro desarrollador pueda continuar el proyecto.
- Mantenimiento mensual opcional (ver Parte 2, sección 10).

---

# PARTE 2: DOCUMENTO DE ALCANCE

## 1. Objetivo

Entregar una tienda online de zapatillas urbanas con panel administrativo propio, pagos en línea a través de Mercado Pago y pedidos por WhatsApp.

## 2. Identidad visual

- Nombre comercial: Zapatillas Munro.
- Símbolo: ZM con corte diagonal.
- Paleta: negro, blanco y grises.
- Estilo: urbano, streetwear, moderno.
- Diseño mobile-first y responsive.

## 3. Origen, autenticidad y publicación de productos

Este punto es un **requisito pendiente de verificación con el proveedor**. Hasta que se cumpla, la tienda no publica productos cuya situación esté sin verificar.

### 3.1 Las cuatro situaciones posibles

| Situación | Qué significa | ¿Se publica? |
|---|---|---|
| `pendiente` | El producto se cargó pero no tiene verificación documental. | **No.** Queda bloqueado. |
| `marca_verificada` | Producto de marca con documentación de origen y autorización de comercialización revisada por el `owner`. | **Sí**, con marca y leyenda de origen. |
| `generico_legitimo` | Producto sin marca, logotipo ni modelo registrado de terceros, cuyo origen legítimo acredita el cliente. | **Sí**, como producto genérico. |
| `rechazado` | Producto que no cumple las condiciones, incluidas las réplicas y los productos que imitan a una marca. | **No.** No puede publicarse sin nueva revisión. |

### 3.2 Requisitos para `marca_verificada`
Antes de la carga, el cliente debe presentar:
- Documentación del proveedor que acredite origen y autenticidad (factura, certificado del importador o autorización de la marca).
- Verificación de que el cliente tiene derecho a comercializar esa marca en Argentina.

La documentación se sube desde el panel (etapa 1) a un espacio privado. Solo el `owner` puede verla, revisarla y aprobarla, y el sistema registra quién la revisó y cuándo. El sistema registra esa revisión, pero no verifica por sí mismo la autenticidad del documento.

### 3.3 Requisitos para `generico_legitimo`
- El producto no lleva marca, logotipo, nombre de modelo ni diseño distintivo registrado de un tercero.
- El cliente declara que el producto tiene origen legítimo y que no imita a ninguna marca.
- El cliente sube al panel la declaración de origen y la documentación de compra que respalde el origen.

### 3.4 Lo que no alcanza para cambiar una situación
- **Quitar un logotipo no convierte una réplica en producto genérico legítimo.** Si el producto imita el diseño, la forma o la identidad visual de una marca, sigue siendo una réplica, aunque no tenga el logo.
- **Cambiar el nombre del modelo no alcanza.** Lo que define la situación es el origen del producto y su semejanza con una marca registrada, no la etiqueta.
- **Un producto no se reclasifica como genérico para evitar la revisión.** Si hay dudas sobre si imita a una marca, se clasifica como `rechazado` hasta que el cliente presente documentación.

### 3.5 Lo que la tienda nunca hace
- No publica réplicas, copias ni productos "inspirados en" una marca.
- No usa logotipos ni nombres de marca sin respaldo documental.
- No afirma originalidad, importación ni autorización sin documentación verificada.
- No tiene funciones diseñadas para generar, mostrar o vender imitaciones.

### 3.6 Bloqueo técnico
La restricción no depende de la pantalla. Se aplica con mecanismos de base de datos (restricciones, triggers, permisos y políticas de acceso) y de servidor (funciones protegidas). Un producto `pendiente` o `rechazado` no puede activarse ni mostrarse en la tienda, ya sea desde el panel, desde la API o modificando datos directamente. Solo el `owner` puede cambiar la situación de origen, y cada cambio queda en la auditoría. El detalle técnico está en la Parte 1, sección 7, que también explica el límite de la protección: ninguna restricción protege contra quien administra la base de datos con todos los privilegios.

## 4. Alcance del catálogo

- Solo zapatillas urbanas y de lifestyle.
- Categorías: urbanas, lifestyle, retro, skate urbano y high-top. Lista pendiente de confirmación.
- Los productos se organizan por categoría, marca (cuando corresponde), talle, precio y disponibilidad.

## 5. Alcance incluido

### 5.1 Tienda pública
- Inicio con destacados y accesos rápidos.
- Catálogo con búsqueda y filtros (categoría, marca, talle, precio).
- Ficha de producto con fotos, descripción, precio y selección de talle.
- Disponibilidad por talle en tiempo real.
- Carrito sin costos ni márgenes.
- Checkout con datos de contacto y envío a coordinar.
- Pago en línea con Mercado Pago (Checkout Pro). Se habilita en la etapa 4.
- Pedido por WhatsApp con mensaje prearmado y código de pedido. Se habilita en la etapa 3.
- Página de seguimiento del pedido.
- Políticas de privacidad y términos de uso (texto provisto por el cliente).
- Compatibilidad: Android, iPhone, tablets y computadoras con navegadores actuales.

### 5.2 Panel administrativo
El detalle de funciones de cada etapa está en la sección 8.

### 5.3 Infraestructura y entrega
- Repositorio de código entregado al cliente.
- Cuentas a nombre del cliente (sección 10.2).
- Entornos de preview y producción.
- Migraciones de base de datos versionadas.
- Pruebas automatizadas de stock, reservas, pagos, costos y permisos.
- Documentación técnica y manual del administrador.
- Capacitación para el uso del panel.

## 6. Fuera del alcance inicial

Estos puntos pueden agregarse como ampliación con presupuesto aparte:

- Cálculo automático de envíos.
- Cuentas de cliente final con historial de compras.
- Cupones y descuentos avanzados.
- Integración con redes sociales o marketplaces.
- Facturación electrónica (AFIP).
- Correos transaccionales personalizados.
- Aplicación nativa para Android o iOS. La tienda funciona como web responsive instalable.
- Múltiples tiendas o sucursales.
- Reportes financieros avanzados.
- Reembolsos automáticos desde el sistema. Los reembolsos son siempre manuales: ni el webhook ni la reconciliación reembolsan ni cancelan pedidos por sí solos.
- Cancelación o devolución de pedidos ya pagados con reintegro de stock. Si un pago ya aprobado figura después como reembolsado o con contracargo, el sistema solo lo detecta y lo señala para revisión.
- Detección automática del envío de mensajes de WhatsApp.

## 7. Entregables

| # | Entregable | Formato | Etapa de entrega |
|---|---|---|---|
| 1 | Tienda pública en producción | URL en el dominio del cliente | Etapa 4 (con pagos) |
| 2 | Panel administrativo | URL protegida | Funcional en etapa 1; completo en etapa 5 |
| 3 | Código fuente | Repositorio a nombre del cliente | Entrega final |
| 4 | Base de datos y migraciones | Supabase del cliente | Entrega final |
| 5 | Documentación técnica | `docs/` en el repositorio | Entrega final |
| 6 | Manual del administrador | PDF y `docs/manual-admin.md` | Entrega final |
| 7 | Capacitación | Sesiones presenciales o virtuales | Entrega final |
| 8 | Acta de entrega | Documento firmado | Entrega final |

Cada entregable aparece una sola vez. El panel no se entrega dos veces.

## 8. Etapas y criterios de aceptación

| Etapa | Contenido | Criterio de aceptación |
|---|---|---|
| **1. Fundamentos y panel funcional** | Proyecto base, identidad visual, Supabase, inicio de la tienda (sin catálogo público). Login del dueño. Productos: alta, edición, activación, archivado y eliminación. Fotografías. Documentación privada de origen: subir, consultar, revisar y reemplazar. Situación de origen con bloqueo técnico de publicación (Parte 1, sección 7). Talles. Stock por variante con ajustes y historial de movimientos. Precio de venta con historial. Costo privado y margen. | El dueño carga productos reales desde Android, iPhone y computadora. Los intentos de publicar productos `pendiente` o `rechazado` fallan desde el panel, la API y SQL directo, verificado con las pruebas de la Parte 1, sección 7.6. Los documentos solo son accesibles para el `owner`. Cada revisión y aprobación queda registrada con usuario y fecha. El costo solo lo ve el `owner`. Las funciones privilegiadas de esta etapa cumplen las reglas y pruebas de la Parte 1, sección 8.7. |
| **2. Catálogo público** | Listado, búsqueda, filtros, fichas, selección de talle y disponibilidad en tiempo real. | Solo se ven productos publicables. Búsqueda y filtros funcionan con datos reales. Ningún costo aparece en la tienda. |
| **3. Carrito, reservas y pedido por WhatsApp** | Carrito. Reservas de 30 y 24 horas. Operaciones de stock (Parte 1, sección 5). Pedido por WhatsApp con mensaje prearmado. Vista mínima en el panel de pedidos `pendiente_confirmacion`, con confirmar, cancelar y tiempo restante. | Sin sobreventa ni reservas duplicadas, verificado con pruebas de concurrencia. El WhatsApp genera código y mensaje correctos. El stock vuelve al disponible al cancelar o vencer. |
| **4. Pagos en línea** | Checkout Pro, webhook con firma validada, consulta del estado real a la API de Mercado Pago, idempotencia por pago, manejo de avisos fuera de orden, rechazo, expiración, pago tardío (`requiere_revision`), pantalla Pagos para revisar con reactivación atómica (Parte 1, sección 5.7.2), registro de reembolso manual (sección 5.7.3) y casos de anomalías, y job de reconciliación periódica (sección 9.4). | Pagos de prueba en sandbox confirmados en todos los casos de la Parte 1, sección 9.1. Ningún pago tardío se confirma sin revisión. La reactivación es atómica: las pruebas de concurrencia (dos reactivaciones simultáneas; reactivación contra una compra de la última unidad) no producen sobreventa, reservas duplicadas ni estados intermedios. Los avisos duplicados, simultáneos y fuera de orden, simulados con datos de prueba, no duplican efectos. La reconciliación detecta y registra las diferencias provocadas a propósito en el entorno de pruebas. Las funciones nuevas cumplen las reglas y pruebas de la Parte 1, sección 8.7. |
| **5. Panel completo** | Se amplía lo entregado en las etapas 1, 3 y 4: listado completo de pedidos con filtros y notas, cambio de estado (`preparando`, `enviado`, `entregado`), vista de reservas, usuarios y roles (`ventas`, `stock`), consulta completa de auditoría con filtros. | Cada rol opera solo lo que le corresponde. Toda acción queda registrada. |
| **6. Entrega** | Capacitación, documentación final, traspaso de cuentas y repositorio. | Acta de entrega firmada. |

Cada etapa se valida con el cliente antes de avanzar. La compra web en producción no se habilita antes de completar la etapa 4.

## 9. Responsabilidades

| Tema | Cliente | Desarrollador |
|---|---|---|
| Lista de productos, talles, precios y costos | ✔ | |
| Documentación de origen y autorización de marca | ✔ | |
| Declaración de origen para productos genéricos | ✔ | |
| Revisión de la documentación y aprobación de la situación de origen (el `owner` del cliente) | ✔ | Provee las funciones y el registro de auditoría |
| Fotografías (propias o con licencia) | ✔ | |
| Textos legales, de garantía y devoluciones | ✔ | |
| Cuentas de servicio a su nombre | ✔ | Acompaña la configuración |
| Cuenta de Mercado Pago y credenciales | ✔ | Integración técnica |
| Dominio | ✔ | Configuración técnica |
| Número de WhatsApp de ventas | ✔ | Integración del enlace |
| Atención de pedidos por WhatsApp | ✔ | Panel y reglas |
| Resolución de los casos de Pagos para revisar y reembolsos manuales en Mercado Pago | ✔ | Pantalla de revisión, registro y reconciliación |
| Desarrollo, pruebas y documentación | | ✔ |
| Capacitación | | ✔ |

## 10. Propiedad, costos y condiciones comerciales

### 10.1 Costo de desarrollo
- Pago único por desarrollo y entrega, por etapas o en un solo pago según acuerdo.
- Montos y plazos: a definir en la propuesta comercial.

### 10.2 Gastos recurrentes del cliente (separados del desarrollo)
Estos servicios los contrata y paga el cliente, a su nombre. No están incluidos en el costo de desarrollo.

| Servicio | Quién lo contrata | Notas |
|---|---|---|
| Dominio | Cliente | Renovación anual. |
| Supabase | Cliente | Base de datos, autenticación y almacenamiento. Plan según volumen. |
| Vercel | Cliente | Hosting. Plan según volumen. |
| Mercado Pago | Cliente | Comisiones por cada venta. |
| WhatsApp Business | Cliente | Sin costo de API en esta etapa. |
| Sentry | Cliente | Opcional. |

Los montos mensuales dependen de los planes y del volumen. Se informan antes de la contratación, no en este documento.

### 10.3 Mantenimiento mensual (opcional)
- Actualizaciones de seguridad y dependencias.
- Monitoreo.
- Backups verificados.
- Soporte de cambios menores.
- Horas de cambios incluidas: a definir.
- Precio: a definir en la propuesta comercial.

### 10.4 Ampliaciones
Presupuestadas por separado.

### 10.5 Propiedad
El cliente es titular de cuentas, dominio, datos y código entregado.

### 10.6 Garantía de corrección
Período a definir tras la entrega, para errores de desarrollo. No cubre cambios de alcance ni fallas de servicios externos.

*Montos y plazos: a definir en la propuesta comercial. No se incluyen en este documento.*

## 11. Decisiones pendientes de confirmación del cliente

| # | Tema | Propuesta actual | Estado |
|---|---|---|---|
| 1 | Camino de productos: marca verificada, genéricos legítimos o ambos | Pendiente de consulta con el proveedor | **No confirmado** |
| 2 | Reserva de pago web | 30 minutos | **No confirmado** |
| 3 | Reserva de pedido por WhatsApp | 24 horas | **No confirmado** |
| 4 | Plazo y responsable para resolver un pago en revisión (tardío o con anomalía) | A definir | **No confirmado** |
| 5 | Criterio de reactivación o reembolso de pagos tardíos | Reactivar si hay stock; si no, reembolso manual | **No confirmado** |
| 6 | Medio de pago y entrega de pedidos por WhatsApp | Se acuerdan fuera de la plataforma | **No confirmado** |
| 7 | Botón manual "el cliente nos escribió" en pedidos WhatsApp | Opcional, solo recordatorio interno | **No confirmado** |
| 8 | Eliminación de productos con historial | Archivar en lugar de borrar | **No confirmado** |
| 9 | Lista de categorías urbanas | urbanas, lifestyle, retro, skate urbano, high-top | **No confirmado** |
| 10 | Envíos en la primera versión | Se coordinan por WhatsApp | **No confirmado** |
| 11 | Monitoreo de errores (Sentry) | Opcional | **No confirmado** |
| 12 | Textos legales, de garantía y devoluciones | Los provee el cliente o su asesor | **No confirmado** |
| 13 | Usuarios y roles del panel | Un `owner`; `ventas` y `stock` en etapa 5 | **No confirmado** |
| 14 | Planes de Supabase y Vercel | Según volumen | **No confirmado** |
| 15 | Quién puede reactivar pagos tardíos, registrar reembolsos y resolver casos de Pagos para revisar | Solo el `owner` | **No confirmado** |
| 16 | Plazo de conservación de la documentación de origen | A definir con el asesor legal del cliente | **No confirmado** |
| 17 | Medios de pago que acreditan con demora en Checkout Pro, si Mercado Pago los ofrece | Sin propuesta: se define antes de la etapa 4 según las opciones disponibles. Estos medios aumentan los pagos que se aprueban después del vencimiento de la reserva | **No confirmado** |

## 12. Requisitos previos a la programación

Ninguno de estos puntos está verificado. Hasta cumplirlos, no se comienza la implementación.

**Del cliente:**
- [ ] Aprobación por escrito de la versión 1.5.
- [ ] Decisión sobre el camino de productos (sección 3) y, para cada marca, documentación de origen y autorización.
- [ ] Para productos genéricos, declaración de origen y documentación de compra.
- [ ] Lista inicial de productos con talles, precios, costos y fotografías con derecho de uso.
- [ ] Dominio registrado a su nombre, o plan para registrarlo.
- [ ] Número de WhatsApp de ventas.
- [ ] Cuenta de Mercado Pago habilitada para cobrar, a su nombre.
- [ ] Textos de privacidad, términos, garantía y devoluciones.
- [ ] Confirmación de las decisiones de la sección 11.

**Del desarrollador (antes de iniciar cada etapa):**
- [ ] Confirmar que las cuentas de Supabase, Vercel y Mercado Pago se crearán a nombre del cliente.
- [ ] Verificar los requisitos de Mercado Pago para Checkout Pro en Argentina, incluidas las notificaciones de pago y la firma de los webhooks.
- [ ] Confirmar el texto de consentimiento según la Ley 25.326 para el checkout.
- [ ] Definir y probar el procedimiento de backup y restauración antes de la entrega.
- [ ] Antes de la etapa 3: plan de pruebas de concurrencia para reservas.
- [ ] Antes de la etapa 1: verificar en Supabase, con el plan del cliente, que los mecanismos de la Parte 1, sección 7 son realizables: permisos por columna, triggers, funciones `SECURITY DEFINER`, políticas de Storage con bucket privado y enlaces firmados. Definir las pruebas de intento de evasión (sección 7.6).
- [ ] Antes de la etapa 1: acordar con el cliente quién tendrá privilegios totales sobre la base y que los cambios de esquema se hagan solo con migraciones versionadas.
- [ ] Antes de la etapa 4: verificar en la documentación de Mercado Pago cómo se notifican y consultan los estados de pago y los reembolsos, para que la reactivación compruebe que el pago sigue aprobado y para saber si el registro de reembolsos se puede verificar contra su API.
- [ ] Antes de la etapa 4: plan de pruebas de pagos en sandbox, incluidos rechazo, expiración, pago tardío, reactivación y concurrencia.
- [ ] Antes de la etapa 1: verificar en Supabase y PostgreSQL, con el plan del cliente, las reglas de la Parte 1, sección 8.7: `search_path` fijo por función, revocación de `EXECUTE` a `PUBLIC`, `anon` y `authenticated` (incluidos los privilegios por defecto), esquema `privado` no expuesto por la API, permisos de creación en `public`, vistas con `security_invoker`, y si es viable un rol propietario de las funciones con privilegios mínimos y sin `BYPASSRLS`. Si ese rol no es viable, documentar la alternativa y sus controles compensatorios antes de implementar.
- [ ] Antes de la etapa 4: verificar en la documentación oficial de Mercado Pago el procedimiento de validación de firma de los avisos; la consulta de un pago por identificador; la búsqueda de pagos por referencia externa y por rango de fechas; la lista de estados y de transiciones posibles; los campos de reembolso y contracargo; los límites de uso de la API; y la política de reintentos de avisos. Ajustar las secciones 9.4.2 a 9.4.7 si difieren.
- [ ] Antes de la etapa 4: definir el mecanismo de jobs programados (liberación de reservas y reconciliación) dentro del stack actual y confirmar que el plan del cliente permite la frecuencia necesaria. Ahí se fijan también la frecuencia de cada pasada, la ventana de la pasada completa y el plazo de `verificado_en`.
- [ ] Antes de la etapa 4: plan de pruebas de avisos duplicados, simultáneos y fuera de orden, y de diferencias de reconciliación, con datos de prueba y no con pagos reales.

---

**Próximo paso:** revisión final de la versión 1.5. No se inicia programación hasta tener la aprobación por escrito y cumplidos los requisitos de la sección 12.
