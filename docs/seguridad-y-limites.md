# Seguridad y límites

[← Volver al README](../README.md)

## Seguridad

> Sin `APP_PASSWORD`, cualquiera que conozca la URL puede ver tus notas. Cargala en Vercel y redesplegá.

- **Contraseña global.** Con `APP_PASSWORD` la web la pide una vez por dispositivo (180 días). Sin ella, la URL no está enlazada ni indexada, pero no es un secreto fuerte.
- **Carpetas con contraseña.** **Ocultan** las notas dentro de la app, pero no las **cifran**: en la base de Neon el texto está en claro. Sirven para que nadie las vea desde la web, no contra alguien con acceso a tu cuenta de Neon o Vercel. Una subcarpeta con contraseña también esconde sus notas en la carpeta de arriba.
- **Intentos fallidos.** Solo se frenan con una espera de menos de un segundo: usá contraseñas largas.
- **Copia en el dispositivo.** Inicio se guarda en el dispositivo para abrir rápido o sin conexión. *Bloquear carpetas* o *Salir* borran esa copia.
- **Claves.** Nunca subas `.env.local` a GitHub (ya está ignorado). `GEMINI_API_KEY`, `XAI_API_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` y `GOOGLE_SERVICE_ACCOUNT_JSON` se cargan solo en Vercel y en tu `.env.local`.
- **Google.** La clave da acceso al calendario que compartiste con esa cuenta y a nada más; si se filtra, borrala en Google Cloud. El texto completo de cada nota con fecha viaja a Google como descripción del evento y lo ve quien tenga acceso a ese calendario. Las notas de carpetas con contraseña nunca se envían.
- **IA.** Al generar un brief, la transcripción completa viaja a Google (Gemini) o a xAI (Grok). En el plan gratis de la API de Gemini, Google puede usar lo que enviás para mejorar sus productos; en el plan con facturación no. Si las reuniones son confidenciales, usá un plan de pago o el prompt para copiar.
- **Repositorio público.** El código no contiene bases de datos ni claves: cada copia usa las suyas. Una copia (fork o clon) no puede acceder a tus datos.

## Límites

### General

- La clasificación es por reglas, no por IA: corregís moviendo la nota y el cambio queda.
- Las fechas se interpretan en hora de Argentina (UTC-3). Una fecha sin año que ya pasó se ignora.
- Lo borrado se recupera con «Deshacer» durante unos minutos; después se elimina para siempre.
- Todo está probado con tests y una base local. La conexión real con Neon, Vercel y Google se valida recién con tu primer despliegue (por eso `/api/health`).
- Los atajos de teclado, el recorte de notas largas y varias pantallas se probaron en Chrome (escritorio y celular simulado); en Safari y en iPhone no.

### Formato de texto

Se ve al guardar, no mientras escribís. Las listas no se anidan, no hay sangría y `**x**` se ve con un solo `*`. Al copiar una nota, o mandarla a Google Calendar, los símbolos viajan tal cual (pegada en WhatsApp se ve con formato); el título del evento sale sin ellos. Las funciones que leen el texto (carpeta, tarea, fecha, acordes) ignoran los símbolos.

### Espacio y archivos

- Audios de canciones, imágenes de links y fotos de notas internas se guardan en la base de Neon (el plan gratis tiene 0,5 GB). Revisá el espacio en el panel de Neon.
- Audio: hasta 20 MB cada uno y 10 por canción. Vercel solo deja pasar 4,5 MB por pedido, así que lo que supera 4 MB se sube en partes de 3 MB que se arman al terminar (las partes sueltas se limpian solas pasadas 6 horas). Quitar un audio borra sus datos.
- Imágenes de links: se achican a 640 px. Fotos de notas internas: una por nota, hasta 2 MB tras achicarlas a 1280 px.
- Compartir una grabación desde la app Grabadora solo funciona en Android con la app instalada, y se probó simulando el envío en Chrome de escritorio.

### Búsqueda y sin conexión

- No entran en la búsqueda general: las notas internas de ejercicios y temas, la transcripción y el brief de las reuniones, y el nombre de un audio (la canción se encuentra por nombre, letra y acordes).
- Requieren conexión: editar, mover o borrar notas, guardar canciones con audio o imágenes, notas internas, abrir y guardar reuniones, crear o quitar recordatorios, desarrollar o revisar frases, tildar «Publicada» y registrar números en Redes, y crear, mover o eliminar colecciones.
- Funcionan sin conexión: escribir notas, agregar frases o barras sueltas, agregar ideas, referentes y observaciones en Redes.

### Por sección

- **Links:** las vistas previas dependen de lo que publique cada sitio (muchas redes y páginas con login no entregan datos). La lectura la hace el servidor, con límite de 6 segundos, y no entra a direcciones privadas. Las colecciones son de un solo nivel.
- **Redes:** los números se cargan a mano (enteros hasta mil millones, uno por plataforma y día; la web trae los últimos 600 registros).
- **Proyectos:** transcripción hasta 400.000 caracteres, 30.000 cada lado y 12.000 la plantilla (una reunión de 40 minutos ronda los 40.000). Si te pasás, la app avisa y no guarda ese campo. La app no transcribe audio: la transcripción viene de otra herramienta. «Lado A» y «Lado B» se interpretan como «lo que pidió el cliente» y «lo que hay que resolver»; si querés otro sentido, cambialo en **Editar plantilla** (los títulos de la respuesta deben seguir siendo «Lado A» y «Lado B»).
- **Médico Clínico:** una disciplina agregada por vos recibe notas y turnos solo si el texto contiene su nombre completo.
- **Gastos:** montos a mano, sin conversión de dólares ni conexión con bancos.
- **Recordatorios:** sin claves de avisos aparecen al abrir la app; con claves, el aviso con la app cerrada depende de que algo llame a `/api/reminders/run` ([guía](recordatorios.md)).
- **Telegram (anterior):** las notas de voz mandadas antes por Telegram siguen allá (Ogg/Opus); la app las lee mientras exista `TELEGRAM_BOT_TOKEN` y no recibe nada nuevo.

### Google Calendar

- Se sincroniza un solo calendario, de 45 días atrás a 180 adelante.
- De un evento tuyo, Google solo le devuelve a la nota el día, la hora y el borrado: un título cambiado en Google no se toma. Si editás el texto de la nota, la fecha se vuelve a leer de ahí.
- Los eventos de varios días se ven solo en el día en que empiezan. Se crean sin invitados ni avisos.
- Con la app cerrada, lo que cambiás en Google se trae recién al abrirla.
- Los colores son los 11 de la paleta de eventos de Google; un color personalizado o el del calendario completo no llega por la API (se elige a mano en Ajustes).
- Se probó con un servidor de Google simulado, no con Google real: la primera conexión se valida con **Probar conexión**.
