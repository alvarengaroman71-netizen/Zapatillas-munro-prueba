# ADR 003: configuración editable desde el panel

**Decisión.** Una tabla `configuracion` de una sola fila guarda nombre de la tienda, WhatsApp, tiempos de reserva, textos legales y el interruptor de compra web. Solo el owner la edita; la tienda lee únicamente los campos públicos.
**Motivo.** El cliente pidió poder editar sin programar. Evita redeploys para cambios comerciales.
