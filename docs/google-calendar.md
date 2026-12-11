# Google Calendar

[← Volver al README](../README.md)

Sin esto la app funciona igual: los eventos quedan en Eventos y no salen de ahí. Con esto, lo que anotás con fecha aparece también en tu Google Calendar, y los cambios de horario o los borrados que hagas en Google vuelven a la nota. La conexión usa una **cuenta de servicio**: una cuenta de Google pensada para programas, sin contraseña ni pantalla de permisos. Se arma una sola vez y lleva unos 15 minutos.

Necesitás una cuenta de Google con el calendario que querés usar (el principal sirve) y entrar a https://console.cloud.google.com con esa cuenta.

## Configuración

1. **Proyecto.** En https://console.cloud.google.com tocá el selector de proyectos (arriba a la izquierda) → **Proyecto nuevo** → nombre `memo` → **Crear**. Comprobá que quede seleccionado.
2. **Activar la API.** Menú ☰ → **APIs y servicios** → **Biblioteca** → buscá **Google Calendar API** → **Habilitar**.
3. **Cuenta de servicio.** Menú ☰ → **IAM y administración** → **Cuentas de servicio** → **Crear cuenta de servicio** → nombre `memo` → **Crear y continuar** → saltá los permisos con **Continuar** → **Listo**. En la lista aparece su correo, algo como `memo@tu-proyecto.iam.gserviceaccount.com`: lo vas a usar en el paso 5.
4. **Clave.** Tocá esa cuenta → pestaña **Claves** → **Agregar clave** → **Crear clave nueva** → **JSON** → **Crear**. Se descarga un archivo `.json`. Google no deja bajarlo de nuevo: si lo perdés, creás otra clave.
5. **Compartir el calendario.** Abrí https://calendar.google.com en la compu → a la izquierda, junto a tu calendario, **⋮** → **Configuración y uso compartido** → **Compartir con personas o grupos específicos** → **Agregar personas y grupos** → pegá el correo de la cuenta de servicio → permiso **Hacer cambios y ver los detalles de los eventos** (no hace falta administrar el uso compartido) → **Enviar**. En la misma pantalla, más abajo, en **Integrar el calendario**, copiá el **ID de calendario**: en el calendario principal es tu correo (`tunombre@gmail.com`).
6. **Cargar las claves en Vercel.** En tu proyecto → **Settings → Environment Variables**:
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: abrí el `.json` con el Bloc de notas, copiá **todo** (de `{` a `}`) y pegalo como valor.
   - `GOOGLE_CALENDAR_ID`: el ID del paso 5.

   Después **redesplegá** (Deployments → ⋯ → Redeploy).
7. **Activar en la app.** En Eventos (o en **Google Calendar**, abajo en la barra lateral) tocá **Conectar** o **Activar** y después **Probar conexión**: tiene que decir «Conectado a «tu calendario» · puede editar». Prendé lo que quieras:
   - **Enviar mis eventos a Google**: antes de activarlo te dice cuántos eventos se van a crear.
   - **Ver mis eventos de Google acá**: muestra tus eventos de Google en Eventos y en Inicio, solo para mirar.
   - **Color de tus eventos**: los eventos que tienen un color propio en Google se ven con ese color. Los que no (los que usan el color del calendario) no traen el dato: elegí acá el mismo color que tiene tu calendario en Google para que se vean igual.

**No pegues nunca el contenido del `.json` en un chat, un mail ni en GitHub**: da acceso a ese calendario. Si se filtra, en Google Cloud → Cuentas de servicio → Claves, borrá la clave y creá otra.

**Si Google no te deja crear la clave** («la creación de claves de cuentas de servicio está inhabilitada», política `iam.disableServiceAccountKeyCreation`): las organizaciones de Google Cloud creadas desde mayo de 2024 la bloquean por defecto, algo típico de cuentas de trabajo o de escuela. Con una cuenta personal (@gmail.com) no pasa. En una cuenta de trabajo, pedile al administrador que lo permita para ese proyecto, o usá una cuenta personal.

## Cómo funciona

- **De la app a Google:** toda nota con fecha, esté en la carpeta que esté, se crea como evento desde hoy en adelante. El título es la primera línea sin la fecha («Turno traumatólogo mañana 15:30» queda «Turno traumatólogo») y la descripción lleva el texto completo, hasta 8000 caracteres. Sin hora es un evento de todo el día; con hora, dura una hora. Si cambiás la fecha, el evento se mueve; si borrás la nota o le sacás la fecha, el evento se borra.
- **De Google a la app:** si movés ese evento en Google, la nota toma el nuevo día u hora. Si lo borrás en Google, la nota se queda sin fecha (el texto no se pierde: si estaba en Eventos pasa a Sin carpeta). Si cambiaste lo mismo en los dos lados, gana el cambio más reciente.
- **Eventos que ya tenías en Google:** aparecen en Eventos con la marca «Google Calendar» y el enlace **Abrir en Google ↗**. Son de solo lectura: se editan en Google. Se ve desde 45 días atrás hasta 180 días adelante.
- **Colores:** en el calendario cada evento lleva su nombre sobre el color que tiene en Google. Si cambiás el color de un evento tuyo en Google, la app lo toma en la próxima sincronización.
- **Cuándo sincroniza:** al abrir la app, al guardar, editar, mover o borrar una nota, cada minuto mientras la tenés abierta y con el botón **Sincronizar**. Si Google falla, reintenta solo a los 2 minutos.
- **Carpetas con contraseña:** sus notas nunca se envían a Google.

## Si algo falla

La franja de Eventos dice qué pasó, y **Ajustes → Probar conexión** muestra el detalle.

| Mensaje | Qué hacer |
|---|---|
| Todavía no cargaste las claves de Google en Vercel. | Faltan las variables del paso 6 o falta redesplegar. |
| No puedo leer GOOGLE_SERVICE_ACCOUNT_JSON. | Se pegó cortado: pegá el archivo completo, de `{` a `}`. |
| Falta GOOGLE_CALENDAR_ID. | Cargá la variable con el ID del paso 5. |
| Google rechazó la clave. | La clave se borró o es de otra cuenta: creá una nueva (paso 4) y reemplazá la variable. |
| Falta activar Google Calendar API en tu proyecto de Google Cloud. | Paso 2, en el mismo proyecto de la cuenta de servicio. Puede tardar unos minutos en reconocerlo. |
| No encuentro ese calendario. | El calendario no está compartido con la cuenta de servicio o el ID está mal (paso 5). |
| La cuenta de servicio solo puede ver el calendario. | Cambiá el permiso a «Hacer cambios y ver los detalles de los eventos». |
| No pude conectar con Google, Google pidió esperar, Google Calendar no responde. | Es pasajero: se reintenta solo. |
