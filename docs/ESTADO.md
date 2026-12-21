# Estado del proyecto (2026-12-21)

**Código nuevo, hecho desde cero.** No reemplaza todavía a la versión publicada en Vercel el 19/12: esa sigue intacta.

| Parte | Estado |
|---|---|
| Base de datos (10 migraciones, RLS, triggers, funciones, storage, jobs) | Hecha. 68 pruebas pasan en PostgreSQL 16. |
| Tienda (inicio, catálogo, producto, carrito, checkout, pedido, legales) | Hecha. Compila y responde. |
| Panel (productos, precios, costos, fotos, talles/stock, origen, pedidos, reservas, pagos, usuarios, auditoría, configuración) | Hecho. |
| Mercado Pago (preferencia, webhook con firma, conciliación) | Programado y con pruebas unitarias. **Falta sandbox.** |
| WhatsApp (pedido con reserva y mensaje armado) | Hecho. Falta el número real. |
| Publicación | **No publicado.** Requiere cuentas del cliente. |

## Cómo retomar
1. Leer `docs/PENDIENTES.md`.
2. Seguir `docs/GUIA-PRINCIPIANTES.md` (o `docs/DESPLIEGUE.md`) con un Supabase de prueba.
3. Probar Mercado Pago en sandbox y recién después encender "Pago en línea" en el panel.
