# Guía para principiantes: cómo poner en marcha Zapatillas Munro

Esta guía está pensada para alguien que nunca publicó una página web. Vas paso a paso, sin saltearte ninguno.
Cada paso dice **qué hacer** y **por qué**. Calculá una tarde para hacerlo tranquilo la primera vez.

> Regla de oro: las cuentas (Supabase, Vercel, Mercado Pago, dominio) se crean **a nombre del cliente**
> o se le transfieren antes de la entrega. Vos las configurás, pero el dueño es él.

---

## 0. Qué es cada cosa (en criollo)

| Pieza | Qué hace | Analogía |
|---|---|---|
| **El código** (esta carpeta) | Es la tienda y el panel. | Los planos y los ladrillos de un local. |
| **GitHub** | Guarda el código en internet. | Un depósito donde queda guardado todo. |
| **Supabase** | Base de datos, usuarios del panel y fotos. | El depósito de mercadería y el libro de ventas. |
| **Vercel** | Publica la página en internet. | El local abierto al público. |
| **Mercado Pago** | Cobra con tarjeta, débito, etc. | El posnet. |
| **WhatsApp** | Pedidos que confirmás chateando. | El teléfono del local. |

La tienda funciona **aunque todavía no tengas Mercado Pago**: los clientes pueden pedir por WhatsApp.

---

## 1. Lo que necesitás tener a mano

- Una computadora con internet.
- Un email del cliente (o tuyo, para probar) para crear las cuentas.
- El archivo **Zapatillas-Munro.zip** (este proyecto).
- El número de WhatsApp de ventas del cliente.

No necesitás instalar programas raros para publicar: todo se hace desde la web.

---

## 2. Subir el código a GitHub

**Por qué:** Vercel publica la página tomando el código desde GitHub. Además queda un respaldo.

1. Entrá a github.com y creá una cuenta (gratis) o ingresá.
2. Arriba a la derecha: **+ → New repository**.
3. Nombre: `zapatillas-munro`. Marcá **Private** (privado). Tocá **Create repository**.
4. En la página nueva, tocá **uploading an existing file**.
5. Descomprimí el ZIP en tu computadora, entrá a la carpeta `zapatillas-munro` y **arrastrá todo su contenido** (no la carpeta, lo que está adentro) a la página de GitHub.
6. Abajo tocá **Commit changes**.

> Si GitHub no te deja arrastrar carpetas, usá **GitHub Desktop** (programa gratis de GitHub): "Add local repository" → elegí la carpeta → "Publish repository".

---

## 3. Crear la base de datos en Supabase

**Por qué:** ahí se guardan productos, stock, pedidos, usuarios del panel y fotos.

1. Entrá a supabase.com → **Start your project** → creá cuenta.
2. **New project**. Nombre: `zapatillas-munro`. Región: **São Paulo** (la más cercana). Inventá una contraseña de base de datos larga y **guardala** en un lugar seguro.
3. Esperá 1 o 2 minutos a que termine de crearse.

### 3.1 Cargar la estructura de la base (las "migraciones")

**Por qué:** la base nace vacía. Las migraciones crean las tablas y todas las protecciones (por ejemplo, que nadie pueda publicar una zapatilla sin origen verificado).

1. En Supabase, menú izquierdo: **SQL Editor** → **New query**.
2. En tu computadora abrí la carpeta `supabase/migrations`. Hay 10 archivos numerados.
3. **En orden** (del 01 al 10): abrí el archivo con el Bloc de notas, copiá todo, pegalo en el SQL Editor y tocá **Run**. Tiene que decir *Success*.
   - Si alguno da error, **pará ahí** y anotá el mensaje: no sigas con el siguiente.
4. Al final, abrí `supabase/verificar-protecciones.sql`, pegalo y tocá **Run**.
   **Tiene que devolver "No rows" (ninguna fila).** Si devuelve filas, cada fila es una protección que falta: avisá antes de seguir.

> Si sabés usar la terminal, existe una forma automática: `npx supabase link` y `npx supabase db push`
> (ver `docs/DESPLIEGUE.md`). No es obligatoria.

### 3.2 Crear el usuario dueño del panel

**Por qué:** el panel tiene usuario y contraseña. El primero es el dueño (owner).

1. En Supabase: **Authentication → Users → Add user → Create new user**.
2. Email del dueño y una contraseña segura. Marcá **Auto Confirm User**. Tocá **Create user**.
3. Volvé al **SQL Editor**, nueva consulta, y pegá esto cambiando el email y el nombre:
   ```sql
   select privado.crear_owner_inicial('dueno@ejemplo.com', 'Nombre del dueño');
   ```
4. **Run**. Esto solo funciona una vez: si ya hay un dueño, no deja crear otro por acá
   (los demás usuarios se crean desde el panel).

### 3.3 Copiar las claves de Supabase

1. En Supabase: **Project Settings → API** (o "API Keys").
2. Anotá estos tres datos (los vas a pegar en Vercel):
   - **Project URL** → va en `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / public key** → va en `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** → va en `SUPABASE_SERVICE_ROLE_KEY`

> ⚠️ La **service_role** es como la llave maestra del local: **no se la mandes a nadie por chat ni la pegues en el código**. Solo va en Vercel.

---

## 4. Publicar la página en Vercel

**Por qué:** Vercel pone la tienda en internet con una dirección (al principio algo como `zapatillas-munro.vercel.app`).

1. Entrá a vercel.com → creá cuenta **con GitHub** (así ve tus repositorios).
2. **Add New → Project** → elegí `zapatillas-munro` → **Import**.
3. Antes de tocar Deploy, abrí **Environment Variables** y cargá una por una:

   | Nombre | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | la Project URL de Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | la anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | la service_role key |
   | `NEXT_PUBLIC_SITE_URL` | por ahora `https://zapatillas-munro.vercel.app` (después, el dominio del cliente) |
   | `CRON_SECRET` | una frase larga inventada, sin espacios, de 32 letras o más (por ejemplo, generala en un generador de contraseñas) |

   Mercado Pago lo dejamos para el paso 7.
4. Tocá **Deploy** y esperá unos minutos.
5. Abrí la dirección que te da Vercel. Tiene que aparecer la tienda (vacía, con el mensaje "Todavía no hay productos publicados").

> Para que la tienda sea pública: en Vercel, **Settings → Deployment Protection**, revisá que
> **Vercel Authentication** no esté bloqueando la dirección de producción. Si está activado, los clientes verían un pedido de inicio de sesión de Vercel.

---

## 5. Entrar al panel y configurar lo básico

1. Andá a `tu-direccion/admin` (por ejemplo `https://zapatillas-munro.vercel.app/admin`).
2. Ingresá con el email y contraseña del dueño (paso 3.2).
3. Andá a **Configuración**:
   - **WhatsApp de ventas**: con código de país y sin espacios. Ejemplo para un celular de Buenos Aires: `5491112345678`.
   - **Textos legales**: pegá la política de privacidad, términos y garantía que te pase el cliente o su abogado.
   - **Marcas**: agregá solo marcas que el cliente pueda vender con documentación.
   - Dejá **"Pago en línea"** apagado por ahora.
4. Tocá **Guardar configuración**.

---

## 6. Cargar una zapatilla (lo que vas a hacer siempre)

Todo desde el panel, sin tocar código. Funciona igual en el celular.

1. **Productos → Nuevo producto.**
   Nombre, estilo, marca (o "Sin marca"), precio (escribilo como lo decís: `89.990`) y tildá los talles. **Crear producto.**
2. En la ficha que se abre:
   - **Fotos**: elegí las fotos y tocá **Subir**. La primera queda como principal.
   - **Talles y stock**: en cada talle, "Sumar", la cantidad y un motivo (ej.: "compra inicial"). **Aplicar.**
   - **Costo y margen**: cargá cuánto te costó; el panel calcula el margen. Esto lo ve solo el dueño.
3. **Origen** (obligatorio para publicar):
   - Subí el documento: **factura del proveedor** o **autorización de la marca** (si tiene marca), o **declaración de origen** / **comprobante de compra** (si es genérica).
   - Abrilo, revisalo y tocá **Aprobar** con una nota.
   - Abajo, **Cambiar situación** a "Marca verificada" o "Genérico legítimo", con una nota.
4. Arriba, cuando los cuatro puntos estén en verde, tocá **Publicar**. Listo: ya aparece en la tienda.

**Para cambiar un precio:** ficha del producto → Precio de venta → escribí el nuevo → **Cambiar precio**.
**Para sumar stock:** ficha → Talles y stock → Sumar → cantidad → motivo → **Aplicar**.

> ¿Por qué tanto paso con el origen? Porque la tienda **no puede** publicar réplicas ni productos sin respaldo.
> Lo controla la base de datos, no solo la pantalla: ni siquiera el programador puede saltearlo sin dejar rastro.

---

## 7. Conectar Mercado Pago (cuando el cliente tenga su cuenta)

**Por qué:** para cobrar en línea. Sin esto, la tienda vende solo por WhatsApp.

1. El cliente entra a **mercadopago.com.ar/developers** con **su** cuenta → **Tus integraciones → Crear aplicación** (tipo: Checkout Pro / pagos online).
2. En la aplicación, **Credenciales de prueba**: copiá el **Access Token** de prueba.
3. En la aplicación, **Webhooks / Notificaciones**:
   - URL: `https://tu-direccion/api/webhooks/mercadopago`
   - Evento: **Pagos**.
   - Guardá y copiá la **clave secreta** que muestra.
4. En Vercel → tu proyecto → **Settings → Environment Variables** agregá:
   - `MP_ACCESS_TOKEN` = el Access Token (primero el de **prueba**)
   - `MP_WEBHOOK_SECRET` = la clave secreta
5. En Vercel → **Deployments** → en el último, **⋯ → Redeploy** (para que tome las claves nuevas).
6. En el panel → **Configuración** → encendé **Pago en línea** → Guardar.
7. **Probá todo con tarjetas de prueba** de Mercado Pago (están en su documentación): un pago aprobado, uno rechazado, uno que vence sin pagar. Revisá que los pedidos cambien de estado en el panel.
8. Recién cuando todo funcione, cambiá `MP_ACCESS_TOKEN` por el **de producción** y volvé a hacer Redeploy.

---

## 8. Poner el dominio del cliente (opcional)

1. En Vercel → **Settings → Domains** → agregá el dominio (por ejemplo `zapatillasmunro.com.ar`).
2. Vercel te dice qué registros copiar en el lugar donde se compró el dominio (en Argentina suele ser NIC.ar + el proveedor de DNS).
3. Cambiá `NEXT_PUBLIC_SITE_URL` en Vercel por la dirección nueva y hacé **Redeploy**.
4. En Mercado Pago, actualizá la URL del webhook con el dominio nuevo.

---

## 9. Las tareas automáticas

La tienda tiene tareas que corren solas (ya están configuradas en `vercel.json`):
- **Liberar reservas vencidas** (cada 15 minutos; en Supabase también cada minuto si está pg_cron).
- **Revisar pagos con Mercado Pago** (cada 15 minutos y una vez por día).

Solo necesitan que `CRON_SECRET` esté cargado en Vercel. Las ves en Vercel → tu proyecto → **Schedules**.

---

## 10. ¿Hace falta conectar algo a Claude (MCP, skills)?

**Para que la tienda funcione, no.** La tienda es independiente: funciona con Supabase, Vercel, Mercado Pago y WhatsApp.

Para que yo (Claude) pueda ayudarte a probarla o publicarla por vos más adelante, sirve:
- **GitHub**: darle acceso a la app de Claude al repositorio `zapatillas-munro` (así puedo leer y subir cambios).
- **Supabase**: conectar Supabase en tus conectores para que pueda revisar la base (solo lectura salvo que me pidas algo).
- **Vercel**: ya está conectado en tu cuenta.

Mercado Pago **no** se conecta a Claude: sus claves van solamente en Vercel.

---

## 11. Si algo sale mal

| Qué ves | Qué hacer |
|---|---|
| La tienda dice "La tienda está en configuración" | Faltan las variables de Supabase en Vercel o no hiciste Redeploy. |
| El panel dice "Tu usuario no tiene acceso" | No corriste `crear_owner_inicial` (paso 3.2) o pusiste otro email. |
| No puedo publicar un producto | Mirá los 4 puntos de "Publicación": casi siempre falta el origen o el stock. |
| No aparece el botón "Pagar con Mercado Pago" | Falta `MP_ACCESS_TOKEN`/`MP_WEBHOOK_SECRET` o el "Pago en línea" está apagado. |
| No aparece "Pedir por WhatsApp" | Falta el número de WhatsApp en Configuración. |
| Un pago aparece en "Pagos para revisar" | El cliente pagó tarde. Leé las instrucciones en esa pantalla: reactivás o devolvés la plata. |

Ante la duda: no borres nada y preguntá.
