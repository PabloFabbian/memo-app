# Recordatorios y avisos al celular

[← Volver al README](../README.md)

Los recordatorios (menú de cada nota → **Recordarme…**) funcionan sin configurar nada: aparecen en una franja arriba cuando abrís la app. Para que además lleguen como notificación, con la app cerrada, hacen falta claves de avisos y algo que le toque la puerta al servidor.

1. **Generá las claves.** En tu compu: `npm run push:keys`. Imprime `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` y `CRON_SECRET`. Cambiá `VAPID_SUBJECT` por tu correo (`mailto:tu@email.com`).
2. **Cargalas en Vercel** (Settings → Environment Variables) y **redesplegá**. La clave privada y `CRON_SECRET` son secretas: no las pegues en chats ni las subas a GitHub.
3. **Activá los avisos en cada dispositivo.** Al crear un recordatorio, el diálogo ofrece **Activar avisos**. En el iPhone hace falta tener la app [instalada](instalacion.md#instalarla-como-app).
4. **Programá el disparo.** El servidor revisa los recordatorios vencidos cada vez que recibe un pedido de la app, pero con la app cerrada necesita que algo lo llame: un servicio de tareas programadas externo (cron-job.org, GitHub Actions o similar) que cada minuto, o cada pocos minutos, haga un `GET` o `POST` a `https://tu-app.vercel.app/api/reminders/run` con el encabezado `Authorization: Bearer TU_CRON_SECRET`. El plan gratis de Vercel solo deja una tarea programada por día, así que no alcanza.

Sin `CRON_SECRET`, ese endpoint rechaza todos los pedidos.
