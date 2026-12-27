# Instalación y publicación

[← Volver al README](../README.md)

1. [Probarla en tu compu](#probarla-en-tu-compu)
2. [Verla con datos de ejemplo](#verla-con-datos-de-ejemplo)
3. [Usar tu propia copia del repositorio](#usar-tu-propia-copia-del-repositorio)
4. [Publicarla](#publicarla): GitHub, Neon, Vercel
5. [Instalarla como app](#instalarla-como-app)
6. [Primer ingreso](#primer-ingreso)
7. [Costos](#costos)

Necesitás Node 22 (o 20.12+).

## Probarla en tu compu

```bash
npm install
npm run dev
```

Abrí http://localhost:3000. Sin `DATABASE_URL` usa una base local en `.data/` (no se sube a GitHub). Alcanza para usar todo menos Google Calendar.

Para forzar la base local aunque tengas `DATABASE_URL` en `.env.local`: `MN_DB=pglite npm run dev` (en PowerShell: `$env:MN_DB="pglite"; npm run dev`).

## Verla con datos de ejemplo

La demo tiene su propia base y datos inventados. Sirve para mostrar la app o sacar capturas sin exponer tus notas, y no toca tu base de Neon ni tu app en Vercel.

```bash
npm run demo        # terminal 1: http://localhost:3100, base aparte en .data/demo
npm run demo:seed   # terminal 2: carga los datos de ejemplo
```

Cerrá `npm run dev` antes: Next no deja correr dos servidores en la misma carpeta. El seed solo corre contra `localhost` y no carga nada si la base ya tiene notas (salvo con `-- --force`). Para empezar de cero, parás la demo y borrás `.data/demo`.

## Usar tu propia copia del repositorio

Si el proyecto lo vas a modificar vos:

1. Hacé un **fork** en GitHub (o clonalo y subilo a un repositorio tuyo).
2. Corré `npm install` y `npm run demo` para ver cómo funciona.
3. Para tenerlo online, creá **tu propia** base en Neon y **tu propio** proyecto en Vercel con las variables de entorno de abajo.

El repositorio no trae ninguna base de datos, clave ni contraseña: cada copia usa la que le cargues en `.env.local` o en Vercel. Una copia tuya nunca puede leer ni modificar la app de otra persona.

## Publicarla

GitHub, Neon y Vercel, unos 15 minutos.

### 1. Subirlo a GitHub

1. Creá un repositorio nuevo en https://github.com/new (privado recomendado). No agregues README ni .gitignore.
2. En la carpeta del proyecto:

```bash
git init
git add .
git commit -m "Memo"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/memo-app.git
git push -u origin main
```

El `.gitignore` ya excluye `node_modules`, `.next`, `.data` y los archivos `.env*`, así que no se filtra ningún secreto.

### 2. Base de datos en Neon

1. Entrá a https://neon.tech y creá una cuenta (el plan gratis alcanza).
2. **Create project**. Nombre a gusto. En **Region** elegí la más cercana a vos (para Buenos Aires, **AWS South America East 1 (São Paulo)**).
3. En el panel del proyecto tocá **Connect** y copiá la **connection string** (empieza con `postgresql://` y termina con `?sslmode=require`). Es tu `DATABASE_URL`.

No hace falta crear tablas: la app las crea sola, junto con las carpetas iniciales, la primera vez que se usa.

### 3. Publicar en Vercel

1. Entrá a https://vercel.com, creá cuenta con GitHub y tocá **Add New → Project**. Elegí tu repositorio.
2. Framework: Next.js (se detecta solo). Antes de desplegar, abrí **Environment Variables** y cargá:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la connection string de Neon |
| `SESSION_SECRET` | texto aleatorio de 32+ caracteres (`openssl rand -hex 32`) |
| `APP_PASSWORD` | recomendada: contraseña global de la web |
| `NEXT_PUBLIC_APP_NAME` | opcional: el nombre visible (por defecto "Memo"; con ese nombre el encabezado muestra el logotipo con la o como disco) |

3. **Deploy**. Cuando termine, Vercel te da una URL como `https://tu-app.vercel.app`.
4. Verificá la base: abrí `https://tu-app.vercel.app/api/health`. Debe decir `{"ok":true}`.

`vercel.json` fija la región de las funciones en São Paulo (`gru1`), cerca de Neon. Si cambiás una variable más adelante, **redesplegá** (Deployments → ⋯ → Redeploy).

El resto de las variables (Google, Gemini, Grok, avisos) está en la [referencia](referencia.md#variables-de-entorno).

<details>
<summary>Si venías usando el bot de Telegram</summary>

Ya no se usa. En Vercel podés borrar `TELEGRAM_WEBHOOK_SECRET` y `TELEGRAM_ALLOWED_USER_ID`, y desconectar el webhook una sola vez (reemplazá `<TOKEN>`): `curl "https://api.telegram.org/bot<TOKEN>/deleteWebhook"`. Dejá `TELEGRAM_BOT_TOKEN` si querés seguir escuchando las notas de voz que ya mandaste: sin esa variable siguen en tu base, pero el audio no suena. No se borra ni se mueve nada: lo que estaba en la Bandeja pasa a **Sin carpeta**.

</details>

## Instalarla como app

- **Android (Chrome):** menú ⋮ → *Instalar app*.
- **iPhone (Safari):** Compartir → *Agregar a pantalla de inicio*.
- **Compu (Chrome/Edge):** ícono de instalar en la barra de direcciones.

Abrila una vez con internet para que quede disponible sin conexión.

**Mandar audios desde la Grabadora (Android):** con la app instalada, abrí una grabación en la app Grabadora, tocá *Compartir* y elegí la app: se abre en Música con el diálogo «Subir audios» y ese archivo. Si la instalaste antes de esta función, Android puede tardar uno o dos días en enterarse; para forzarlo, desinstalala y volvé a instalarla. Desde la web, en **Subir audios** elegí «Archivos» o «Audio», no «Grabadora» (esa entrada solo graba en el momento). En iPhone no se probó.

## Primer ingreso

La primera vez que entrás a una base vacía, Memo muestra una guía corta de cuatro pasos: cómo funciona, qué secciones querés usar, el tema y cómo instalarla. Las secciones que desmarcás se quitan (las que ya tienen notas se conservan) y la guía no vuelve a aparecer. Si tu base ya tenía datos de antes, no se muestra.

Con `APP_PASSWORD` cargada, primero ves la pantalla de contraseña y después la guía.

## Costos

Cada persona usa sus propias cuentas, así que el proyecto original no paga nada por tu copia y vos tampoco si te quedás en los planes gratis:

- **Vercel:** plan Hobby, gratis para uso personal.
- **Neon:** plan Free, sin tarjeta.
- **Gemini (opcional):** `GEMINI_API_KEY` de Google AI Studio, que tiene nivel gratis. No cargues una clave de xAI (`XAI_API_KEY`): es prepago y es la única parte que se paga.

Si no cargás las claves de IA, esa parte queda apagada y el resto funciona igual. No agregues una tarjeta en ninguno de los tres servicios, así un exceso de uso se frena en lugar de cobrarse. Los límites de cada plan los define cada proveedor y pueden cambiar: conviene mirarlos al crear la cuenta.

## Siguientes pasos

- [Seguridad y límites](seguridad-y-limites.md): leelo antes de usarla con información personal.
- Opcionales: [Google Calendar](google-calendar.md), [WhatsApp](whatsapp.md), [avisos al celular](recordatorios.md).
