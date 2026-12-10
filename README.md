# Mis notas

Una web de notas, tareas y recordatorios para reemplazar el grupo de WhatsApp en el que estás solo. Además guarda música, gastos, proyectos y turnos médicos, ordena sola lo que le tirás y se acuerda de lo que vos te olvidás. Es de una sola persona, vive en tu propia base de datos y se instala en el celular como una app.

![Inicio](docs/screenshots/inicio-escritorio.png)

> Todas las capturas de este README salen de la app corriendo en una compu con datos inventados (ver [Demo con datos de ejemplo](#demo-con-datos-de-ejemplo)). Nada de lo que ves es de nadie.

## Qué hace, en pocas palabras

Escribís una frase y la app decide dónde va. «Turno traumatólogo el viernes 15:30» termina en Médico Clínico y en el calendario; «comprar yerba» queda como tarea; un link se guarda con su foto; una letra con acordes se ordena sola en Música. Si se equivoca, la movés con un toque y listo.

Además: funciona sin internet, se ve bien en el celular, tiene 6 temas y se puede instalar como app.

## Un recorrido

### Inicio: lo de hoy, lo que tenés que hacer y nada más

La fecha, los tres objetivos que elegiste para hoy, tus listas (Diarios, Materiales, Sociales y De año) con barra de progreso y un campo para sumar sin salir de la pantalla. Arriba de todo, la **barra del mes** (se llena a medida que pasan los días) y, justo debajo, la **línea del hábito de 21 días**: elegís un hábito, y cada día que lo cumplís se pinta. Podés marcarlo a mano o dejar que cuente solo cuando completás tus objetivos del día.

Clic derecho (o mantener apretado en el celular) sobre cualquier objetivo o nota abre un menú: **Copiar**, **Editar**, **Recordarme…** y **Eliminar**.

![Menú contextual de una nota](docs/screenshots/menu-contextual.png)

### Eventos: las fechas se detectan solas

Escribís «cumple de Sofi 4/12 21hs» y aparece en el calendario, en «Hoy» y en «Próximos». Si querés, también viaja a tu Google Calendar (y vuelve si lo movés allá).

![Eventos](docs/screenshots/eventos-escritorio.png)

### Música: canciones, álbumes y barras sueltas

Cada canción tiene Nombre, Letra, Acordes y varios audios. Los **álbumes y EPs** son una sección propia, con portada, descripción y su lista de canciones. En el celular, deslizás hacia los costados para pasar a la canción anterior o a la siguiente. Las ideas sin contexto van a **Barras sueltas**.

![Música](docs/screenshots/musica-escritorio.png)
![Álbum](docs/screenshots/album-escritorio.png)

### Gastos: lo que se va apenas cobrás

Cargás tu ingreso mensual y cada servicio con su día de cobro (en pesos o en dólares, y se pueden pausar). La tarjeta de arriba te dice cuánto se va apenas ingresa, cuánto te queda libre y cuál es el próximo cobro. Debajo, **Fantasmas**: secciones de cuadros sueltos que armás vos (por ejemplo, «Para este año») y que no suman al total del mes.

![Gastos](docs/screenshots/gastos-escritorio.png)

### Proyectos: un cliente, sus reuniones, su brief

Una carpeta por cliente y, adentro, sus reuniones. Cada reunión guarda la transcripción (pegada o importada desde .txt, .md, .srt o .vtt) y un brief en dos lados. Podés armar el prompt para pegarlo en la IA que uses o, si cargás una clave de xAI, pedirle el brief a Grok sin salir de la app.

![Proyectos](docs/screenshots/proyectos-escritorio.png)
![Reunión](docs/screenshots/reunion-escritorio.png)

### Médico Clínico y Psicóloga

**Médico Clínico** tiene una pestaña por disciplina, el próximo turno (reprogramable), notas, «para llevar», preguntas y un **historial de consultas**: cada consulta junta las notas y preguntas que llevaste, la respuesta que te dieron y el turno vinculado. **Psicóloga** guarda la próxima sesión, temas para charlar, ejercicios con sus notas internas y mensajes para copiar.

![Médico Clínico](docs/screenshots/medico-escritorio.png)
![Psicóloga](docs/screenshots/psicologa-escritorio.png)

### Links, frases y redes

**Links** son tarjetas con vista previa y colecciones, como los guardados de Instagram. **Frases sueltas** se divide en «Por revisar» y «Revisadas», con espacio para desarrollar cada una. **Redes** junta ideas de contenido, identidad, referentes y un seguimiento de seguidores y visitas con gráfico.

![Links](docs/screenshots/links-escritorio.png)
![Frases sueltas](docs/screenshots/frases-escritorio.png)
![Redes](docs/screenshots/redes-escritorio.png)

### En el celular

Las secciones se abren desde una **barra flotante** (Inicio, Eventos y Buscar) y el botón **+** despliega un menú con todas las secciones y «Nueva nota». En Inicio, un botón al lado del **+** abre el historial de objetivos.

<p>
  <img src="docs/screenshots/inicio-movil.png" alt="Inicio en el celular" width="19%">
  <img src="docs/screenshots/menu-plus-movil.png" alt="Menú del botón +" width="19%">
  <img src="docs/screenshots/musica-movil.png" alt="Música en el celular" width="19%">
  <img src="docs/screenshots/album-movil.png" alt="Álbum en el celular" width="19%">
  <img src="docs/screenshots/eventos-movil.png" alt="Eventos en el celular" width="19%">
</p>
<p>
  <img src="docs/screenshots/carpeta-movil.png" alt="Frases sueltas en el celular" width="19%">
  <img src="docs/screenshots/gastos-movil.png" alt="Gastos en el celular" width="19%">
</p>

### Seis temas

Blanco, Salvia, Arcilla, Bosque, Ciruela y Brasa. Se recuerda el que elegiste en cada dispositivo.

<p>
  <img src="docs/screenshots/tema-blanco.png" alt="Tema Blanco" width="32%">
  <img src="docs/screenshots/tema-salvia.png" alt="Tema Salvia" width="32%">
  <img src="docs/screenshots/tema-arcilla.png" alt="Tema Arcilla" width="32%">
</p>
<p>
  <img src="docs/screenshots/tema-bosque.png" alt="Tema Bosque" width="32%">
  <img src="docs/screenshots/tema-ciruela.png" alt="Tema Ciruela" width="32%">
  <img src="docs/screenshots/tema-brasa.png" alt="Tema Brasa" width="32%">
</p>

## Y además

- **Se clasifica sola** en carpetas (médico por disciplina, psicóloga, música, links, frases, objetivos, eventos, redes y, con su tag, proyectos). Si no está segura, la nota queda en **Sin carpeta**; si se equivoca, la movés y el cambio queda.
- **Detecta fechas y horas** («turno mañana 15:30», «cumple de Mati 3/12 21hs») y las junta en Eventos.
- **Recordatorios**: desde el menú de cualquier nota, **Recordarme…** elige un momento y la app te avisa, incluso con avisos al celular si los activás (sección 11).
- **Formato como en WhatsApp** en cualquier texto: `*negrita*`, `_cursiva_`, `~tachado~`, `` `código` ``, viñetas, listas y citas, con atajos de teclado (Ctrl + B, Ctrl + I…).
- **Eventos con Google Calendar** (opcional): las notas con fecha también aparecen en tu calendario, y los cambios de allá vuelven a la nota. Guía en la sección 7.
- **Buscar** en todo con el campo de arriba (en el celular, la pestaña Buscar).
- **Editar y borrar**: arrastrá una nota hacia la izquierda, o usá el menú contextual. Borrar avisa con «Deshacer».
- **Funciona sin conexión**: lo que escribís sin internet queda en el dispositivo y se envía solo cuando vuelve.
- **Carpetas con contraseña** opcional, y una contraseña global para toda la web.
- **Importa tus chats de WhatsApp** (sección 6) y se instala como app en el celular y la compu (sección 5).

Stack: Next.js 16, React 19, Tailwind 4, Neon (Postgres), Vercel.

---

## 1. Probarlo en tu compu (opcional, sin cuentas)

Necesitás Node 22 (o 20.12+).

```bash
npm install
npm run dev
```

Abrí http://localhost:3000. Si no definís `DATABASE_URL`, usa una base local en `.data/` (no se sube a GitHub). Con eso ya podés usar todo menos la conexión con Google Calendar.

Tests: `npm test`. Chequeo de tipos: `npm run typecheck`.

### Demo con datos de ejemplo

Para mostrar la app (o sacar capturas) sin exponer tus notas, hay una demo con su propia base y datos inventados. No toca tu base de Neon ni tu app en Vercel.

1. Cerrá `npm run dev` si lo tenés abierto (Next no deja correr dos servidores en la misma carpeta).
2. En una terminal: `npm run demo`. Levanta la app en http://localhost:3100 con una base local aparte en `.data/demo`, sin contraseña, sin Neon, sin Google ni claves de IA ni de avisos, aunque tengas todo eso en `.env.local`.
3. En otra terminal, con la demo andando: `npm run demo:seed`. Carga objetivos, eventos, canciones y álbumes con portada, gastos, proyectos con reuniones, turnos médicos, links, frases y números de Redes. Todo genérico.
4. Abrí http://localhost:3100.

El seed corre solo contra `localhost` (con otra dirección se niega) y no carga nada si la base ya tiene notas, salvo que agregues `-- --force`. Para empezar de cero, parás la demo y borrás la carpeta `.data/demo`.

## 2. Subirlo a GitHub

1. Creá un repositorio nuevo en https://github.com/new (privado recomendado). No agregues README ni .gitignore.
2. En la carpeta del proyecto:

```bash
git init
git add .
git commit -m "Mis notas"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

El `.gitignore` ya excluye `node_modules`, `.next`, `.data` y los archivos `.env*`, así que no se filtra ningún secreto.

## 3. Base de datos en Neon

1. Entrá a https://neon.tech y creá una cuenta (el plan gratis alcanza).
2. **Create project**. Nombre a gusto. En **Region** elegí **AWS South America East 1 (São Paulo)**: es la más cercana a Buenos Aires.
3. En el panel del proyecto tocá **Connect** y copiá la **connection string** (empieza con `postgresql://` y termina con `?sslmode=require`).
4. Guardala: es tu `DATABASE_URL`.

No hace falta crear tablas a mano: la app las crea sola (y las carpetas iniciales) la primera vez que se usa.

## 4. Publicar en Vercel

1. Entrá a https://vercel.com, creá cuenta con GitHub y tocá **Add New → Project**. Elegí tu repositorio.
2. Framework: Next.js (se detecta solo). Antes de desplegar, abrí **Environment Variables** y cargá:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la connection string de Neon |
| `SESSION_SECRET` | texto aleatorio de 32+ caracteres (`openssl rand -hex 32`) |
| `NEXT_PUBLIC_APP_NAME` | el nombre que quieras (por defecto "Mis notas") |
| `APP_PASSWORD` | opcional: contraseña global, ver "Seguridad" |

3. **Deploy**. Cuando termine, Vercel te da una URL como `https://tu-app.vercel.app`.
4. Verificá que la base responda: abrí `https://tu-app.vercel.app/api/health` → debe decir `{"ok":true}`.

El archivo `vercel.json` fija la región de las funciones en São Paulo (`gru1`) para que quede cerca de Neon.

Si cambiás una variable más adelante, hay que **redesplegar** (Deployments → ⋯ → Redeploy) para que tome efecto.

**Si venías usando el bot de Telegram:** ya no se usa. En Vercel podés borrar `TELEGRAM_WEBHOOK_SECRET` y `TELEGRAM_ALLOWED_USER_ID`, y desconectar el webhook una sola vez (reemplazá `<TOKEN>`): `curl "https://api.telegram.org/bot<TOKEN>/deleteWebhook"`. Dejá `TELEGRAM_BOT_TOKEN` si querés seguir escuchando las notas de voz que ya mandaste: sin esa variable siguen en tu base, pero el audio no suena. No se borra ni se mueve nada: lo que estaba en la Bandeja pasa a **Sin carpeta**.

## 5. Instalarla como app

- **Android (Chrome):** menú ⋮ → *Instalar app*.
- **iPhone (Safari):** Compartir → *Agregar a pantalla de inicio*.
- **Compu (Chrome/Edge):** ícono de instalar en la barra de direcciones.

Abrila una vez con internet para que quede disponible sin conexión.

**Mandar audios desde la Grabadora del celular (Android):** con la app instalada, abrí una grabación en la app Grabadora, tocá *Compartir* y elegí la app: se abre en Música con el diálogo «Subir audios» ya con ese archivo. Si la instalaste antes de esta versión, Android puede tardar uno o dos días en enterarse de que ahora recibe audios; para forzarlo, desinstalala y volvé a instalarla. Desde la web, en **Subir audios** elegí «Archivos» o «Audio» y no «Grabadora»: esa entrada del selector solo sirve para grabar en el momento y no deja elegir archivos. En iPhone esta función no se probó.

## 6. Pasar tus chats de WhatsApp

1. En WhatsApp: abrí el chat o grupo → ⋮ → **Más → Exportar chat → Sin multimedia**.
2. Si te llega un `.zip`, descomprimilo para obtener el `.txt`.
3. En la web: **Importar de WhatsApp** (barra lateral) → elegí uno o varios `.txt`, o pegá el texto. De cada chat ves cuántas notas salen, el primer y el último mensaje, y el formato de fecha detectado.

Cada mensaje queda como una nota separada, con su fecha y hora originales, y el feed las ordena cronológicamente aunque el archivo venga desordenado. Los mensajes de varias líneas se mantienen juntos; multimedia, mensajes eliminados y avisos del sistema se omiten.

**Formatos que entiende:** iPhone (`[18/11/2026, 14:22:05] Nombre: texto`) y Android (`18/11/2026 14:22 - Nombre: texto`), con 12 o 24 horas (`p. m.`, `PM`), separadores `/`, `.` o `-`, y fechas día/mes/año, mes/día/año (exportaciones en inglés) o año primero (`2026-11-18`). El orden día/mes o mes/día se detecta solo. Si las fechas se pueden leer de las dos formas, la vista previa lo avisa: mirá el primer y el último mensaje y cambiá el formato a mano antes de importar.

**Ya importado:** el diálogo lista cada chat importado con su cantidad de notas y un botón **Borrar**. Para corregir una importación, borrá ese chat y volvé a importar el archivo original. Las notas importadas antes de esta versión aparecen como «Importado antes de esta versión»: si algún chat salió pegado o desordenado, borralas ahí y reimportá el `.txt` (si no, quedan repetidas). Las notas en carpetas con contraseña bloqueadas no se tocan.

Importar dos veces el mismo chat (mismo nombre de archivo) no duplica nada. Con un archivo de otro nombre, se toma como otro chat. Si importás muchos mensajes, el feed carga lo anterior solo al subir hasta el final de lo cargado.

Qué pasa con el grupo en sí: WhatsApp no permite que otra app lea o escriba ahí, así que **el reemplazo es manual**: a partir de ahora anotás en la web (instalada en el celular) y el grupo queda como archivo.

## 7. Eventos con Google Calendar (opcional)

Sin esto la app funciona igual: los eventos quedan en Eventos y no salen de ahí. Con esto, lo que anotás con fecha aparece también en tu Google Calendar, y los cambios de horario o los borrados que hagas en Google vuelven a la nota. La conexión usa una **cuenta de servicio**: una cuenta de Google pensada para programas, sin contraseña ni pantalla de permisos. Se arma una sola vez y lleva unos 15 minutos.

Necesitás una cuenta de Google con el calendario que querés usar (el principal sirve) y entrar a https://console.cloud.google.com con esa cuenta.

1. **Proyecto.** En https://console.cloud.google.com tocá el selector de proyectos (arriba a la izquierda) → **Proyecto nuevo** → nombre `mis-notas` → **Crear**. Comprobá que quede seleccionado.
2. **Activar la API.** Menú ☰ → **APIs y servicios** → **Biblioteca** → buscá **Google Calendar API** → **Habilitar**.
3. **Cuenta de servicio.** Menú ☰ → **IAM y administración** → **Cuentas de servicio** → **Crear cuenta de servicio** → nombre `mis-notas` → **Crear y continuar** → saltá los permisos con **Continuar** → **Listo**. En la lista aparece su correo, algo como `mis-notas@tu-proyecto.iam.gserviceaccount.com`: lo vas a usar en el paso 5.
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

### Cómo funciona

- **De la app a Google:** toda nota con fecha, esté en la carpeta que esté, se crea como evento desde hoy en adelante. El título es la primera línea sin la fecha («Turno traumatólogo mañana 15:30» queda «Turno traumatólogo») y la descripción lleva el texto completo, hasta 8000 caracteres. Sin hora es un evento de todo el día; con hora, dura una hora. Si cambiás la fecha, el evento se mueve; si borrás la nota o le sacás la fecha, el evento se borra.
- **De Google a la app:** si movés ese evento en Google, la nota toma el nuevo día u hora. Si lo borrás en Google, la nota se queda sin fecha (el texto no se pierde: si estaba en Eventos pasa a Sin carpeta). Si cambiaste lo mismo en los dos lados, gana el cambio más reciente.
- **Eventos que ya tenías en Google:** aparecen en Eventos con la marca «Google Calendar» y el enlace **Abrir en Google ↗**. Son de solo lectura: se editan en Google. Se ve desde 45 días atrás hasta 180 días adelante.
- **Colores:** en el calendario cada evento lleva su nombre sobre el color que tiene en Google. Si cambiás el color de un evento tuyo en Google, la app lo toma en la próxima sincronización.
- **Cuándo sincroniza:** al abrir la app, al guardar, editar, mover o borrar una nota, cada minuto mientras la tenés abierta y con el botón **Sincronizar**. Si Google falla, reintenta solo a los 2 minutos.
- **Carpetas con contraseña:** sus notas nunca se envían a Google.

### Si algo falla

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

## 8. Uso diario

**Tags opcionales** al escribir (se sacan del texto y fuerzan la carpeta): `#psico`, `#musica`, `#barra`, `#medico`, `#frase`, `#link`, `#obj`, `#tarea`, para objetivos `#diario`, `#material`, `#social`, `#año`, y para Redes `#instagram` (o `#insta`, `#ig`), `#linkedin`, `#portfolio`, `#identidad`, `#referente`, `#seguimiento` y `#mejorar`, y para Proyectos `#proyecto` (o `#proyectos`) y `#cliente` (o `#clientes`): si en la nota está el nombre de un cliente que ya creaste, cae en su carpeta. Con `#link` pasa lo mismo con las colecciones de Links: `#link Recetas https://…` guarda el link en la colección «Recetas».

**Sin carpeta:** las notas que el clasificador no pudo ubicar (y las que quedan sueltas cuando borrás una carpeta) aparecen en «Sin carpeta» mientras haya alguna: en la barra lateral y, en el celular, como tarjeta en el Inicio. Para ordenarlas, abrí el menú ⋯ de la nota y elegí **Mover**; cuando no queda ninguna, la entrada desaparece sola.

**Formato de texto:** funciona en toda la app: notas nuevas, editar, ejercicios y sus notas, preguntas, objetivos, frases, mensajes y eventos. Escribís los símbolos y el texto se ve con formato al guardar.

| Escribís | Se ve |
|---|---|
| `*negrita*` | **negrita** |
| `_cursiva_` | *cursiva* |
| `~tachado~` | ~~tachado~~ |
| `` `código` `` | texto monoespaciado |
| ```` ```varias líneas``` ```` | bloque monoespaciado (se abre con ``` en un renglón y se cierra con ``` en otro) |
| `- cosa`, `* cosa` o `• cosa` | viñeta |
| `1. cosa` | lista numerada |
| `> cosa` | cita |

Las reglas son las de WhatsApp: el símbolo de apertura va pegado a la primera letra y el de cierre pegado a la última (`*así*` sí, `* así *` no); no se formatea dentro de una palabra (`mi_archivo_final`, `2*3*4`); el formato no cruza renglones; y los links y el código se dejan como están por dentro. Se pueden combinar: `*_negrita y cursiva_*`.

**Atajos de teclado** (en Mac, Cmd en lugar de Ctrl): seleccioná el texto, o dejá el cursor sobre una palabra, y apretá **Ctrl + B** para negrita o **Ctrl + I** para cursiva. Si ya tiene el formato, el atajo lo quita. Sin selección ni palabra, deja el par de símbolos con el cursor en el medio. Con varios renglones seleccionados, el formato se aplica a cada renglón. Los demás atajos son los de WhatsApp Web:

| Atajo | Hace |
|---|---|
| Ctrl + B | negrita |
| Ctrl + I | cursiva |
| Ctrl + Shift + X | tachado |
| Ctrl + E | código en línea |
| Ctrl + Shift + M | bloque monoespaciado |
| Ctrl + Shift + 8 | viñetas |
| Ctrl + Shift + 7 | lista numerada |
| Ctrl + Shift + 9 | cita |

Los atajos también se pueden deshacer con Ctrl + Z. Los campos de nombres (carpetas, disciplinas, canciones), los de links (dirección, título y descripción), los acordes y el cuadro donde se pegan chats de WhatsApp no usan formato: ahí los atajos no hacen nada. En el celular no hay atajos: escribí los símbolos a mano.

**Tareas:** frases que empiezan con un verbo ("comprar…", "llamar…", "hay que…") o con `[ ]` quedan como tarea con casillero. Al marcar una tarea como hecha aparece «Deshacer» unos segundos. También podés convertir cualquier nota desde el menú ⋯. El botón **Pendientes · N** arriba de la lista filtra las tareas sin completar de la carpeta en la que estés.

**Objetivos:** todo lo que guardes dentro de la carpeta Objetivos (o de sus subcarpetas) es una tarea con casillero. En Inicio, cada lista muestra hasta 6 ítems, los pendientes primero, con «Ver las N» para abrir la carpeta completa y un campo para agregar. **Diarios** cuenta los pendientes y lo que completaste hoy; la fecha de Inicio resume cuántos de Diarios cumpliste hoy. Para que una frase caiga en la lista correcta, usá el tag (`#social`, `#material`…) o movela con el menú ⋯. Sin tag, las tareas se reparten por palabras clave: «hoy» o «todos los días» → Diarios; «este año» → De año; amigos, familia o cumpleaños → Sociales; «comprarme», «ahorrar» o «auto» → Materiales; el resto va a Extras. Esas reglas están en `src/lib/classify.ts`.

**Editar y borrar:** arrastrá la nota hacia la izquierda (con el dedo, con el mouse apretado o con dos dedos en el trackpad) y se revelan ✕ *Borrar* y ✎ *Editar*; las dos acciones también están en el menú ⋯. Con teclado, tabulá hasta los íconos y la nota se abre. Solo una queda abierta a la vez: tocar afuera o apretar Esc la cierra. **Borrar** es inmediato y muestra «Deshacer», que devuelve la nota con sus audios e imagen; pasados unos 10 minutos lo borrado se descarta del todo. **Editar** abre un diálogo según el tipo de nota: texto común, canción (cuatro campos) o link (tarjeta).

**Música:** cada canción tiene Nombre, Letra, Acordes y uno o más Audios, cada uno con su nombre (hasta 10 por canción). En la ficha, el **▶** junto a «Editar» reproduce el audio (con una barra para adelantar o volver). Si la canción tiene más de un audio, debajo del título aparece una fila de botones con el nombre y la duración de cada uno: tocar uno lo reproduce, tocar el que está sonando lo pausa, y suena uno solo a la vez. Una canción con un solo audio se ve igual que siempre. Los acordes quedan siempre a la derecha de la letra, debajo de «Editar», y se quedan fijos mientras bajás por una letra larga; en el celular el panel es más angosto (los acordes se acomodan en columna), pero sigue al costado. Si la lista de acordes es más alta que la pantalla, se desplaza dentro del propio panel. Una canción sin acordes usa todo el ancho para la letra. **Nueva canción** y **Editar** tienen una sección **Audios**: cada audio es una tarjeta con su ▶, su nombre (se escribe ahí mismo; si lo dejás vacío se llama «Audio 1», «Audio 2»…), una barra para adelantar o volver, la duración y el peso. **Grabar** usa el micrófono del navegador y **Subir archivos** acepta varios a la vez (el nombre sale del archivo); cada audio puede pesar hasta 20 MB y una canción puede tener hasta 10: la grabación se corta sola al llegar al máximo y un archivo más pesado se rechaza con un aviso. El tacho de cada tarjeta quita ese audio: los que todavía no se subieron salen al instante, y los ya guardados muestran «se quita al guardar» con un «Deshacer». Todo se aplica al tocar **Guardar** (o **Crear canción**), con el avance «Subiendo 1 de 3…»; si algún audio falla, la canción igual se guarda y un aviso cuenta cuál no se pudo subir. **Subir audios** (arriba, en Música) acepta varios archivos de una vez: cada uno se guarda como una canción nueva (el nombre sale del archivo y lo podés cambiar) o se suma como otro audio de una canción que ya tengas (no reemplaza los que tenía y le podés poner nombre), con barra de progreso, reintento de los que fallen y sin repetir las canciones ya creadas. **Nueva canción** abre el formulario vacío. Las notas que ya tenías en Música se completan solas al editarlas: el primer renglón pasa a ser el nombre, la línea de acordes va a Acordes y el resto a Letra.

**Álbumes y EPs:** en Música, **Álbumes y EPs** es una sección propia, arriba de la lista de canciones. **Nuevo álbum** pide el nombre y, si querés, una descripción y una portada (se achica antes de guardarse); cada tarjeta muestra la portada y la cantidad de canciones. Al abrir un álbum ves su encabezado con **Editar álbum** y solo sus canciones. Una canción se asigna a un álbum desde su ficha (el selector **Álbum**) y aparece en la lista con el nombre del álbum al lado de los acordes. En el celular, deslizá hacia la izquierda o la derecha sobre la ficha de una canción para pasar a la siguiente o a la anterior de la lista.

**Barras sueltas:** el botón **Barras sueltas** (arriba, junto a *Nueva canción*) abre un panel con las barras que se te ocurren sin contexto. En pantalla ancha queda a la derecha y en el celular se abre como una hoja abajo; en los dos casos podés seguir navegando las letras con el panel abierto. Se escribe con Enter (Shift+Enter baja de línea), y cada barra se puede copiar, editar y borrar con «Deshacer». Sin conexión se guardan y se envían al volver la red. Con `#barra` caen ahí directo. Viven en una subcarpeta de Música que no aparece en la barra lateral y no se mezclan con la lista de canciones ni con su contador; sí salen en la búsqueda general. El panel abierto se recuerda en pantalla ancha.

**Links:** la primera vez que se muestra un link, el servidor lee la página y trae título, descripción e imagen (los datos «Open Graph» que publican los sitios). La tarjeta muestra la foto a la izquierda, el título arriba a la derecha y la descripción abajo. **Editar** permite cambiar el título y la descripción (solo cambia cómo se ve en la app, no el texto de la nota), subir una imagen, pegar la dirección de otra o quitarla, y **Traer de nuevo desde el sitio** vuelve a leer la página. Si el sitio no da datos (Instagram y varios más bloquean esto) se ve una letra de color y el título sale de la dirección: completalo a mano.

**Colecciones de Links:** la pantalla de Links tiene una sección **Colecciones** que funciona como las carpetas de guardados de Instagram. **Nueva colección** crea una (por ejemplo «Recetas») y aparece como una tarjeta con la foto del último link que tenga imagen (si ninguno la tiene, un ícono de carpeta) y la cantidad de links. Al abrirla ves solo sus links, con las mismas tarjetas y «Por ver / Vistos»; el campo para pegar un link nuevo lo guarda directamente ahí. Debajo de las colecciones, **Todo lo guardado** junta todos los links, estén o no en una colección, y los que están en una dicen «En Recetas». **Mover** (en cada link, cuando hay al menos una colección) abre «Guardar en una colección» para pasarlo a otra o sacarlo con «Sin colección». **Editar colección** (en el encabezado de cada una) cambia el nombre y el color, o la elimina: sus links no se borran, vuelven a Links. Con `#link Recetas https://…` se guarda directo en esa colección (el nombre tiene que estar completo en la nota; no importan mayúsculas ni tildes, y si coinciden varias gana el nombre más largo). Las colecciones también se ven como subcarpetas en la barra lateral, y una colección con contraseña (se pone al crearla con el **+** de la barra lateral) muestra «Bloqueada» en su tarjeta, sin foto ni cantidad.

**Barra del mes y barra lateral:** la barra del mes cuenta con la hora de Argentina, incluye la fracción del día en curso, se actualiza sola cada minuto y marca los cuartos del mes (25 %, 50 % y 75 %). En pantallas grandes, el botón de la izquierda del encabezado reduce la barra lateral a íconos: en ese modo las carpetas con contraseña muestran un candado chico, «Sin carpeta» un punto, y las subcarpetas de la carpeta activa se ven como puntos. La carpeta o sección que tenés abierta se marca con un fondo translúcido de su color (más sutil en los temas claros y algo más marcado en los oscuros), con las letras de siempre; si abriste una subcarpeta, se marca esa fila. Médico Clínico no despliega sus disciplinas (se cambian con las pestañas de su pantalla). Objetivos no está en la barra lateral: estando en esa pantalla, las carpetas que agregues vos dentro de Objetivos se ven debajo de Inicio.

**Carpetas:** el **+** de la barra lateral abre «Nueva carpeta»: nombre, dónde va (raíz, otra carpeta o una subcarpeta), color propio o heredado y, si querés, contraseña (se escribe dos veces). El ⋯ del encabezado de una carpeta permite renombrar, cambiar color, moverla o eliminarla (las notas no se borran: quedan sin carpeta; si era una colección de Links, sus links vuelven a Links).

**Con contraseña:** al crear la carpeta podés ponerle una (mínimo 4 caracteres). Mientras esté bloqueada, sus notas no aparecen en la búsqueda ni en los conteos, ni se envían a Google Calendar, y al entrar ves una pantalla de «Carpeta protegida» con el campo de contraseña. Se desbloquea 8 horas en ese navegador, o hasta tocar *Bloquear carpetas*. La contraseña no se puede cambiar después.

**Eventos:** calendario del mes, con el nombre de cada evento sobre su color (hasta 3 por día; si hay más, «+N más»; en el celular, un punto de color por evento), el botón **Hoy** para volver al mes actual, los paneles «Hoy» y «Próximos» (filtros Todos / Con hora / Sin hora; tocá un día para ver solo ese). En pantalla ancha los dos paneles quedan a la derecha del calendario, uno sobre otro; cuando el ancho no alcanza (celular, o con la barra lateral abierta en una ventana chica) van debajo. Reúne toda nota con fecha, esté en la carpeta que esté: las que vienen de otra carpeta dicen «Detectado de una nota» y enlazan a su origen. El botón **Evento** crea uno con título, fecha y hora opcional. Con Google Calendar conectado, al final de la pantalla hay una línea chica con el estado y los botones **Sincronizar** y **Ajustes** (sección 7); los eventos que vienen de Google llevan la marca «Google Calendar» y no se editan acá.

**Psicóloga:** próxima sesión (la nota con fecha de la carpeta; los borradores de *Mensajes* no cuentan), y tres listas: temas a charlar y ejercicios (los dos con casillero) y mensajes para ella con botón *Copiar*. Al tildar un ejercicio, sale de *Ejercicios pendientes* y pasa a **Ejercicios completados** (un grupo que se abre y se cierra, sin tachar nada); si lo destildás, vuelve a pendientes. Los temas funcionan igual: *Temas a charlar* muestra cuántos quedan para la próxima sesión, **Agregar tema** suma uno y, al tildarlo, pasa a **Temas charlados**.

**Ejercicios y temas con notas internas:** en *Ejercicios pendientes* o *completados*, tocá un ejercicio (por ejemplo «¿Qué quiero conseguir con la terapia?») y se abre como una página propia: arriba el título y su descripción, con *Marcar como hecho* y *Editar ejercicio*; abajo un espacio para escribir todas las notas internas que quieras. Cada nota puede llevar **una foto** (con el botón *Foto*, o pegándola desde el portapapeles) y un **link** con vista previa; si querés más fotos, sumás otra nota. Se editan y se borran arrastrando hacia la izquierda, igual que el resto, con «Deshacer». Lo que escribís queda como borrador en el dispositivo hasta que tocás *Guardar nota* (o Ctrl/Cmd + Enter). Las notas internas **no aparecen en ninguna otra parte**: ni en la búsqueda ni en los conteos; solo se ven dentro de su ejercicio, y heredan la contraseña de la carpeta si la tiene. Si borrás el ejercicio, sus notas se conservan mientras dure el «Deshacer» y después se eliminan con él. Los temas a charlar se abren y se comportan igual (con *Marcar como charlado*, *Editar tema* y «Volver a los temas»): la descripción de cada tema se escribe en las líneas que siguen al título. La foto se achica a 1280 px de lado mayor antes de subirse (máximo 2 MB) y se guarda en la base de Neon. Las notas internas necesitan conexión: no se guardan para verlas sin internet. En el celular, el botón «Volver a los ejercicios» (o el Atrás del teléfono) regresa a la lista.

**Médico Clínico:** cada disciplina es una pestaña con sus notas, turnos y preguntas; en la barra lateral no se despliegan. **Agregar disciplina** (arriba a la derecha) crea una nueva con el nombre que pongas, con el color de la carpeta, y **Editar disciplina** permite renombrarla, cambiarle el color, moverla o eliminarla (las notas no se borran: quedan sin carpeta). Una nota que empieza con `#medico cardiología …` o un turno como «turno cardiología el 3/12 a las 10hs» cae sola en la disciplina cuyo nombre aparezca en el texto (sin importar mayúsculas ni tildes; si hay varias coincidencias gana el nombre más largo). Las disciplinas que vienen de fábrica siguen con sus propias reglas.

**Frases sueltas:** la pantalla se divide en dos: **Por revisar** y **Revisadas** (en el celular son dos pestañas). Cada tarjeta tiene **Desarrollar**, que abre un cuadro para escribir tu reflexión sobre la frase (con *Guardar* o *Guardar y marcar revisada*), **Mover a…**, que abre las carpetas sugeridas (la primera, según el texto; Música › Barras sueltas está entre ellas) y **Marcar revisada**, con «Deshacer». Se muestran de a 6 por lado, con «Ver las N restantes». La reflexión se ve en la tarjeta y debajo de la frase en cualquier lista, y la búsqueda también la encuentra. **Buscar** resalta lo encontrado, sin importar mayúsculas ni tildes. El botón **Atrás** del navegador o del celular vuelve a la sección anterior.

**Redes:** una carpeta con siete lugares que se recorren con las pestañas de arriba. **Ideas** tiene una lista por plataforma (Instagram, LinkedIn y Portfolio: tres columnas en la compu, apiladas en el celular) y cada idea lleva un casillero **Publicada**. Al tildarlo la idea pasa de «Por publicar» a «Publicadas» (con «Deshacer»); los dos botones de arriba a la derecha cambian de una lista a la otra, y las chips «Todas / Instagram / LinkedIn / Portfolio» muestran una sola plataforma. Las ideas nunca cuentan como tareas: el casillero es solo de publicación, y la app no publica nada por vos. Lo que guardes en Redes sin elegir plataforma aparece en una columna «Sin plataforma». **Identidad** junta tu bio, tu tono y lo que querés transmitir, como tarjetas. **Referentes** guarda cuentas o perfiles que te inspiran: si pegás el link se ve con vista previa (Instagram y otros bloquean la lectura: ahí se completa a mano, igual que en Links). **Seguimiento** tiene una tarjeta por plataforma con el último número en grande, cuánto subió o bajó desde el registro anterior, un gráfico de evolución (al pasar el mouse o tocar se ve el valor de cada día) y el formulario **Registrar**: seguidores en Instagram y LinkedIn, visitas del período en Portfolio, con la fecha (hoy por defecto, podés cargar días anteriores). Hay un solo valor por plataforma y por día: si registrás otro el mismo día, reemplaza al anterior. En «Historial» ves los registros y cada uno se borra con «Deshacer». Más abajo, **Observaciones** para anotar qué pasó cuando los números se movieron. **Por mejorar** es una lista de cambios con casilleros: todo lo que guardes ahí es una tarea y cuenta en los pendientes. Con un tag (`#instagram`, `#linkedin`, `#portfolio`…) la nota va directo a su lugar. Al actualizar la app, la carpeta Redes y sus siete subcarpetas se crean solas.

**Proyectos:** una carpeta por cliente, con sus reuniones adentro. La pantalla principal muestra una tarjeta por cliente (cuántas reuniones tiene, la fecha de la última y cuántas ya tienen brief), la lista «Reuniones recientes» de todos los clientes y, si hace falta, «Sin cliente» para lo que llegó con el tag `#proyecto` pero sin el nombre de un cliente (se asigna con Editar). **Agregar cliente** (arriba a la derecha) crea la carpeta con el color de la sección; **Editar cliente** permite renombrarlo, cambiarle el color, ponerle contraseña o borrarlo (las reuniones no se borran: quedan sin carpeta). Dentro de un cliente, **Nueva reunión** pide solo el título. Al tocar una reunión se abre como página propia: arriba el título, la **Fecha** de la reunión (por defecto el día en que la creaste, se puede cambiar) y el botón **Armar prompt para la IA**; abajo, la **Transcripción** y los dos lados del brief. En la transcripción pegás el texto o tocás **Importar archivo** (también podés arrastrar el archivo hasta el cuadro): se leen .txt, .md, .srt y .vtt de hasta 3 MB; en los subtítulos se sacan los números y las horas, y quedan los nombres de quien habla cuando el archivo los trae. Si ya había una transcripción, la app pregunta si reemplazarla o agregar la nueva al final. Importar y **Vaciar** avisan con «Deshacer». **Lado A** es lo que pidió el cliente y **Lado B** es lo que hay que resolver: los escribís vos o los carga la IA. Todo se guarda solo mientras escribís («Guardando…», «Guardado»); si se corta internet, se guarda cuando vuelva, y si cerrás la reunión antes de eso, el borrador queda en el dispositivo y al reabrirla la app ofrece **Recuperar** o **Descartar** esos cambios. **Armar prompt para la IA** abre un cuadro con el prompt ya armado (cliente, reunión, fecha, transcripción y, si querés, los briefs de las reuniones anteriores de ese cliente) y su tamaño aproximado en caracteres y tokens. Tocás **Copiar prompt**, lo pegás en la IA que uses y la respuesta la pegás en el segundo cuadro: la app reconoce los títulos «Lado A» y «Lado B», te dice qué encontró y **Cargar en la reunión** los separa en cada lado (con «Deshacer»). **Editar plantilla** cambia el texto base del prompt para todos los clientes; se reemplazan `{{cliente}}`, `{{reunion}}`, `{{fecha}}`, `{{transcripcion}}`, `{{lado_a}}`, `{{lado_b}}`, `{{anteriores}}` y `{{brief_actual}}`, y **Usar la original** vuelve al texto de fábrica. Sin clave, la app no llama a ninguna IA: copiás y pegás vos. Con `XAI_API_KEY` cargada (sección «Variables de entorno»), la reunión suma el botón **Generar con Grok**, que manda ese mismo prompt a xAI y carga la respuesta en los dos lados; la clave vive solo en el servidor. Una nota con `#proyecto` (o `#cliente`) y el nombre de un cliente cae en su carpeta como reunión. Al actualizar la app, la carpeta Proyectos se crea sola, al final de la lista.

**Menú de cada nota y recordatorios:** clic derecho sobre una nota o un objetivo (en el celular, mantenerlo apretado) abre el menú con **Copiar**, **Editar**, **Recordarme…** y **Eliminar**. **Recordarme…** ofrece «En 15 minutos», «En 1 hora», «Mañana 9:00», «En una semana» u «Otro momento». Los recordatorios pendientes se ven en una franja arriba, y con los avisos activados llegan al celular aunque la app esté cerrada (sección 11).

**Hábito de 21 días:** la línea fina debajo de la barra del mes. Tocala para elegir el hábito, el primer día y cuándo cuenta un día: «Cuando completo mis objetivos del día» o «Lo marco yo» (tocás cada día para marcarlo o desmarcarlo). Si se corta la racha, la app avisa y podés **Reiniciar desde hoy**; al cumplir los 21 días queda «Hábito creado».

**Gastos:** una tarjeta por servicio (nombre, monto, día del mes en que se cobra, en pesos o en dólares), que se pueden editar y pausar. Arriba, **Se va apenas ingresa** suma lo que se cobra por mes y, con tu ingreso cargado (**Cambiar ingreso**), cuánto te queda libre y cuál es el próximo cobro. **Fantasmas** son secciones con cuadros sueltos que armás con **Nueva sección** (por ejemplo «Para este año»): muestran su propia suma y no cuentan en el total mensual. Los montos son a mano: la app no se conecta con ningún banco.

**Historial de consultas (Médico Clínico):** dentro de cada disciplina, una consulta agrupa las notas y preguntas que llevabas, la **Respuesta** que te dieron y el turno vinculado. Si desvinculás el turno, o ya no existe, las notas de esa consulta vuelven a pendientes.

**En el celular:** abajo flota una barra con Inicio, Eventos y Buscar. El botón **+** despliega un menú con todas las secciones y **Nueva nota**; en Inicio, el botón de al lado abre el historial de objetivos. La barra flotante acompaña en todas las secciones.

**Actualización:** la app consulta de a un pedido por cambio de sección y se refresca sola cada minuto mientras la usás. Si pasan 3 minutos sin tocarla, deja de consultar hasta que vuelvas: así la base de Neon puede descansar.

**Sin conexión:** podés escribir notas nuevas. Quedan marcadas "Sin enviar" y se mandan solas al volver internet. Editar, mover o borrar notas, guardar canciones con audio o imágenes de links y escribir notas internas en un ejercicio sí requiere conexión. Sin internet ves lo último que cargaste en ese dispositivo.

## 9. Seguridad: leelo

- **Sin `APP_PASSWORD`, cualquiera que conozca la URL puede ver tus notas** (excepto las carpetas con contraseña). La URL no está enlazada ni indexada, pero no es un secreto fuerte. Para cerrarla del todo cargá `APP_PASSWORD` en Vercel y redesplegá: la web pide la contraseña una vez por dispositivo (180 días).
- El Inicio se guarda en el dispositivo para abrir rápido o sin conexión. Al tocar *Bloquear carpetas* o *Salir* esa copia se borra.
- Las carpetas con contraseña **ocultan** las notas dentro de la app, pero no las **cifran**: en la base de Neon el texto está en claro. Sirve para que nadie las vea desde la web, no contra alguien con acceso a tu cuenta de Neon o Vercel.
- Una subcarpeta con contraseña también esconde sus notas en la carpeta de arriba: no salen en su lista, su búsqueda ni sus conteos hasta que la desbloqueás.
- Los intentos fallidos de contraseña solo se frenan con una espera de menos de un segundo. Usá contraseñas largas.
- No subas nunca `.env.local` a GitHub (ya está ignorado). Lo mismo vale para `XAI_API_KEY`, `VAPID_PRIVATE_KEY` y `CRON_SECRET`: se cargan solo en Vercel y en tu `.env.local`.
- La clave de Google (`GOOGLE_SERVICE_ACCOUNT_JSON`) vive solo en las variables de Vercel. Da acceso al calendario que compartiste con esa cuenta y a nada más de tu cuenta de Google; si se filtra, borrala en Google Cloud. El texto completo de cada nota con fecha viaja a Google como descripción del evento, y lo ve quien tenga acceso a ese calendario. Las notas de carpetas con contraseña nunca se envían.

## 10. Límites que conviene conocer

- La clasificación es por reglas, no por IA: acierta con lo habitual y falla con lo ambiguo. Corregís moviendo la nota y el cambio queda.
- Las fechas se interpretan en hora de Argentina (UTC-3). Una fecha sin año que ya pasó se ignora.
- Las notas de voz que ya habías mandado por Telegram siguen guardadas allá (formato Ogg/Opus): la app solo las lee, mientras exista `TELEGRAM_BOT_TOKEN`, y no recibe nada nuevo. Se reproducen en Chrome, Edge y Firefox. Los audios nuevos se graban o se suben desde la app y quedan en tu base.
- Formato: se ve al guardar la nota, no mientras escribís (los campos son de texto simple). Las listas no se anidan, no hay sangría, `**x**` se ve con un solo `*` y un símbolo dentro de un título que ya está en negrita no se nota. Al copiar una nota, o mandarla a Google Calendar como descripción, los símbolos viajan tal cual (pegada en WhatsApp se ve con formato); el título del evento sale sin ellos. Las funciones que leen el texto (carpeta, tarea, fecha y hora, acordes) ignoran los símbolos.
- Los atajos de teclado y el recorte de las notas largas en las tarjetas se probaron en Chrome (escritorio y celular simulado); en Safari y en el iPhone no se pudieron probar.
- Los audios de las canciones y las imágenes de los links se guardan en la propia base de Neon (el plan gratis tiene 0,5 GB). Cada audio puede pesar hasta 20 MB y una canción puede tener hasta 10, así que una sola canción llega a ocupar bastante; quitar un audio borra sus datos de la base. Como Vercel solo deja pasar 4,5 MB por pedido, lo que supera 4 MB se sube en partes de 3 MB que se arman en la base al terminar (si un corte deja partes sueltas, se limpian solas pasadas 6 horas). Con audios grandes el espacio se llena rápido: revisá el panel de Neon. Las imágenes se achican a 640 px antes de guardarse.
- Las fotos de las notas internas de los ejercicios y los temas también viven en Neon: una por nota, de hasta 2 MB después de achicarlas a 1280 px. Con muchas fotos conviene revisar el espacio usado en el panel de Neon.
- Compartir una grabación desde la app Grabadora hacia la app instalada solo funciona en Android y con la app instalada; se probó simulando el envío en Chrome de escritorio, no en un teléfono real. Subir audios necesita conexión.
- Desarrollar una frase, marcarla como revisada y editar o borrar una barra suelta requieren conexión; agregar una barra o una frase sí funciona sin internet.
- Redes: los números de Seguimiento se cargan a mano, la app no los lee de Instagram ni de LinkedIn. Son números enteros (hasta mil millones), uno por plataforma y por día; la web trae los últimos 600 registros. Agregar ideas, referentes u observaciones funciona sin internet; tildar «Publicada» o un casillero de Por mejorar, registrar y borrar números requieren conexión. El gráfico y el resto de la pantalla se probaron en Chrome (escritorio y celular simulado), no en un teléfono real.
- Proyectos: la transcripción y los dos lados del brief se guardan aparte de la nota (hasta 400.000 caracteres la transcripción, 30.000 cada lado y 12.000 la plantilla del prompt; una reunión de 40 minutos ronda los 40.000). **No entran en la búsqueda general** ni en los conteos: solo se ven dentro de su reunión, y heredan la contraseña de la carpeta del cliente. Si te pasás del máximo, la app avisa y no guarda ese campo (nunca corta el texto en silencio). Abrir y guardar una reunión requiere conexión; sin internet podés seguir escribiendo y queda como borrador en ese dispositivo. La app no transcribe audio y solo usa IA si vos cargás `XAI_API_KEY`: la transcripción tiene que venir de otra herramienta (la de tu videollamada, por ejemplo) como texto o subtítulos. «Lado A» y «Lado B» se interpretaron como «lo que pidió el cliente» y «lo que hay que resolver»; si querés otro sentido, cambialo en el prompt desde **Editar plantilla** (los títulos de la respuesta tienen que seguir siendo «Lado A» y «Lado B» para que la app los separe). Se probó con archivos de ejemplo en Chrome (escritorio y celular simulado), no con tus transcripciones reales ni en un teléfono.
- Las notas internas de los ejercicios y los temas requieren conexión, no se guardan para verlas sin internet y no entran en la búsqueda general (es a propósito: solo se ven dentro de su ejercicio o tema).
- El nombre de un audio no entra en la búsqueda general: la canción se encuentra por su nombre, su letra y sus acordes. Al actualizar desde una versión anterior, el audio que ya tenía cada canción pasa solo a ser su «Audio 1» (no se copia ni se borra nada).
- Las colecciones de Links son de un solo nivel: una carpeta creada dentro de una colección se ve como una carpeta común. La foto de cada colección sale del link más reciente que tenga imagen, así que depende de lo que publique el sitio (ver las vistas previas, más abajo); crear, mover y eliminar colecciones requiere conexión.
- Las notas de Médico Clínico y los turnos se asignan a una disciplina agregada por vos solo si el texto contiene su nombre completo, tal como lo escribiste al crearla.
- Las vistas previas dependen de lo que publique cada sitio: muchas redes sociales y páginas con login no entregan datos. La lectura la hace el servidor, con un límite de 6 segundos, y no entra a direcciones privadas. Los links dentro de las notas internas usan el mismo método.
- Recordatorios: sin las claves de avisos, el recordatorio aparece cuando abrís la app. Con claves, el aviso con la app cerrada depende de que algo llame a `/api/reminders/run` (sección 11); el plan gratis de Vercel solo permite una tarea programada por día. Crear o quitar un recordatorio requiere conexión.
- Gastos: los montos se cargan a mano, no hay conversión automática de dólares a pesos ni conexión con bancos.
- Lo borrado se puede recuperar con «Deshacer» durante unos minutos; después se elimina para siempre.
- Google Calendar: se sincroniza un solo calendario. La ventana va de 45 días atrás a 180 días adelante. De un evento tuyo, Google solo le devuelve a la nota el día, la hora y el borrado: si cambiás el título en Google, la app no lo toma (el título sale de la nota). Si después editás el texto de la nota, la fecha se vuelve a leer de ese texto. Los eventos de varios días se ven solo en el día en que empiezan. Los eventos se crean sin invitados ni avisos. Con la app cerrada, lo que cambiás en Google se trae recién al abrirla.
- Los colores de Google son los 11 de la paleta de eventos; un color personalizado que armes en Google no llega por la API, y el color del calendario completo tampoco: se elige a mano en Ajustes.
- Google Calendar se probó con un servidor de Google simulado, no con Google real: la primera conexión real se valida con **Probar conexión**.
- Todo está probado con tests y una base local; la conexión real con Neon, Vercel y Google se valida recién con tu primer despliegue (por eso el paso de `/api/health`).

## 11. Recordatorios y avisos al celular (opcional)

Los recordatorios (menú de cada nota → **Recordarme…**) funcionan sin configurar nada: aparecen en una franja arriba cuando abrís la app. Para que además lleguen como notificación, con la app cerrada, hacen falta claves de avisos y alguien que le toque la puerta al servidor.

1. **Generá las claves.** En tu compu: `npm run push:keys`. Imprime `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` y `CRON_SECRET`. Cambiá `VAPID_SUBJECT` por tu correo (`mailto:tu@email.com`).
2. **Cargalas en Vercel** (Settings → Environment Variables) y **redesplegá**. La clave privada y `CRON_SECRET` son secretas: no las pegues en chats ni las subas a GitHub.
3. **Activá los avisos en cada dispositivo.** Al crear un recordatorio, el diálogo ofrece **Activar avisos**. En el iPhone hace falta tener la app instalada (sección 5).
4. **Programá el disparo.** El servidor revisa los recordatorios vencidos cada vez que recibe un pedido de la app, pero con la app cerrada necesita que algo lo llame: un servicio de tareas programadas externo (por ejemplo cron-job.org, GitHub Actions o similar) que cada minuto o cada pocos minutos haga un `GET` o `POST` a `https://tu-app.vercel.app/api/reminders/run` con el encabezado `Authorization: Bearer TU_CRON_SECRET`. El plan gratis de Vercel solo deja una tarea programada por día, así que no alcanza para esto.

Sin `CRON_SECRET`, ese endpoint rechaza todos los pedidos.

## Variables de entorno

| Variable | Obligatoria | Para qué |
|---|---|---|
| `DATABASE_URL` | sí (en producción) | Conexión a Neon |
| `SESSION_SECRET` | sí (en producción) | Firma las cookies de carpetas desbloqueadas y de sesión |
| `TELEGRAM_BOT_TOKEN` | no | Solo para escuchar las notas de voz que ya mandaste por Telegram |
| `APP_PASSWORD` | no | Contraseña global de la web |
| `NEXT_PUBLIC_APP_NAME` | no | Nombre visible (por defecto "Mis notas") |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | para Google Calendar | Contenido completo del archivo JSON de la cuenta de servicio |
| `GOOGLE_CALENDAR_ID` | para Google Calendar | Calendario a sincronizar (tu correo de Google, para el principal) |
| `XAI_API_KEY` | para Grok | Clave de xAI; habilita **Generar con Grok** en las reuniones |
| `XAI_MODEL` | no | Modelo de Grok a usar (por defecto `grok-4.3`) |
| `XAI_BASE_URL` | no | Dirección de la API de xAI (por defecto `https://api.x.ai/v1`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | para avisos al celular | Claves de las notificaciones (se generan con `npm run push:keys`) |
| `CRON_SECRET` | para avisos al celular | Contraseña del disparador `/api/reminders/run` |

Para forzar la base local aunque tengas `DATABASE_URL` en `.env.local`: `MN_DB=pglite npm run dev` (en Windows PowerShell: `$env:MN_DB="pglite"; npm run dev`).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compila y sirve en modo producción |
| `npm test` | Tests (lógica y base de datos) |
| `npm run typecheck` | Verifica tipos |
| `npm run db:migrate` | Crea tablas en la base de `DATABASE_URL` (opcional: se hace sola) |
| `npm run push:keys` | Genera las claves de los avisos al celular y el `CRON_SECRET` |
| `npm run demo` | Levanta la app en http://localhost:3100 con una base local aparte (`.data/demo`) |
| `npm run demo:seed` | Carga datos de ejemplo en la demo (solo contra `localhost`) |

## Estructura

```
src/app            páginas y rutas de la API
src/components     interfaz (feed, barra lateral, diálogos, temas)
src/lib            clasificador, fechas, acordes, importador de WhatsApp, base de datos, vistas y carga de estado (`state.ts`, `view.ts`)
src/lib/gcal       Google Calendar: cliente de la API, conversión nota ↔ evento y sincronización
src/lib/redes.ts   cálculos de Redes (números, variación, escala del gráfico); la vista está en `src/components/RedesView.tsx` y el seguimiento en `src/components/Metrics.tsx`
src/lib/proyectos.ts  reglas de Proyectos (armado del prompt, separación de Lado A y Lado B, lectura de .srt y .vtt, límites); las pantallas están en `src/components/ProyectosView.tsx`, `Reunion.tsx` y `PromptDialog.tsx`, y el guardado automático en `src/lib/client/useDoc.ts`
src/components/LinksView.tsx  Links y sus colecciones; `src/lib/sidebar.ts` decide qué subcarpetas despliega la barra lateral
src/lib/audios.ts  lista de audios de cada canción (nombres, límite de 10, direcciones); la reproducción está en `src/components/SongPlayer.tsx` y el editor en `src/components/NoteEditor.tsx`
src/lib/telegramVoice.ts  lectura de las notas de voz viejas que están en Telegram
src/lib/format.ts  lectura del formato (negrita, cursiva, listas…); `formatEdit.ts` arma los atajos
src/proxy.ts       contraseña global opcional
public/sw.js       service worker (modo sin conexión y recepción de audios compartidos desde el celular)
tests              tests con Vitest
scripts            migración, claves de avisos y la demo con datos de ejemplo (`demo.ts`, `demo-seed.ts`)
docs/screenshots   capturas de este README (salen de la demo)
```

Los temas viven en `src/app/globals.css` (variables CSS) y `src/lib/themes.ts`. Las carpetas iniciales, en `src/lib/seed.ts`; las reglas de clasificación, en `src/lib/classify.ts`; las notas internas de los ejercicios, en `src/lib/entries.ts` y `src/components/Exercise.tsx`; el dibujo del texto con formato, en `src/components/Rich.tsx`, y los atajos de teclado, en `src/components/FormatKeys.tsx` (para que un campo no los use, agregale `data-plain`).
