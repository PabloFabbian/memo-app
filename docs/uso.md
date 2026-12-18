# Uso diario

[← Volver al README](../README.md)

**Escribir y ordenar:** [Cómo clasifica](#cómo-clasifica) · [Tags](#tags) · [Sin carpeta](#sin-carpeta) · [Tareas](#tareas) · [Formato de texto](#formato-de-texto) · [Atajos de teclado](#atajos-de-teclado) · [Editar y borrar](#editar-y-borrar) · [Menú de cada nota](#menú-de-cada-nota-y-recordatorios)

**Inicio:** [Objetivos](#objetivos) · [Hábito de 21 días](#hábito-de-21-días)

**Secciones:** [Música](#música) · [Studio](#studio) · [Links](#links) · [Eventos](#eventos) · [Gastos](#gastos) · [Proyectos](#proyectos) · [Redes](#redes) · [Médico Clínico](#médico-clínico) · [Psicóloga](#psicóloga) · [Frases sueltas](#frases-sueltas)

**Organización:** [Carpetas](#carpetas) · [Con contraseña](#carpetas-con-contraseña) · [Barra del mes y barra lateral](#barra-del-mes-y-barra-lateral)

**La app:** [En el celular](#en-el-celular) · [Sin conexión](#sin-conexión) · [Actualización](#actualización)

---

## Escribir y ordenar

### Cómo clasifica

Escribís una frase y la app la manda a una carpeta por reglas (no usa IA): palabras clave, fechas y formato. Acierta con lo habitual y falla con lo ambiguo; corregís moviendo la nota desde el menú ⋯ y el cambio queda. Las reglas están en `src/lib/classify.ts`.

### Tags

Un tag al escribir fuerza la carpeta y se saca del texto.

| Tag | Carpeta |
|---|---|
| `#psico`, `#musica`, `#barra`, `#medico`, `#frase`, `#link`, `#obj`, `#tarea` | la sección con ese nombre (`#barra` = Barras sueltas) |
| `#diario`, `#material`, `#social`, `#año` | lista de Objetivos |
| `#instagram` (`#insta`, `#ig`), `#linkedin`, `#portfolio`, `#identidad`, `#referente`, `#seguimiento`, `#mejorar` | lugar de Redes |
| `#proyecto`, `#cliente` | Proyectos: si la nota nombra a un cliente que ya creaste, cae en su carpeta |

Con `#link` pasa lo mismo con las colecciones: `#link Recetas https://…` guarda el link en «Recetas».

### Sin carpeta

Las notas que el clasificador no pudo ubicar (y las que quedan sueltas al borrar una carpeta) aparecen en «Sin carpeta» mientras haya alguna: en la barra lateral y, en el celular, como tarjeta en Inicio. Abrí el menú ⋯ de la nota y elegí **Mover**; cuando no queda ninguna, la entrada desaparece sola.

### Tareas

Las frases que empiezan con un verbo («comprar…», «llamar…», «hay que…») o con `[ ]` quedan como tarea con casillero. Al marcarla aparece «Deshacer» unos segundos. También podés convertir cualquier nota desde el menú ⋯. El botón **Pendientes · N**, arriba de la lista, filtra las tareas sin completar de la carpeta abierta.

### Formato de texto

Funciona en toda la app. Escribís los símbolos y el texto se ve con formato al guardar.

| Escribís | Se ve |
|---|---|
| `*negrita*` | **negrita** |
| `_cursiva_` | *cursiva* |
| `~tachado~` | ~~tachado~~ |
| `` `código` `` | texto monoespaciado |
| ```` ```varias líneas``` ```` | bloque monoespaciado (``` en un renglón al abrir y otro al cerrar) |
| `- cosa`, `* cosa` o `• cosa` | viñeta |
| `1. cosa` | lista numerada |
| `> cosa` | cita |

Las reglas son las de WhatsApp: el símbolo de apertura va pegado a la primera letra y el de cierre a la última (`*así*` sí, `* así *` no); no se formatea dentro de una palabra (`mi_archivo_final`); el formato no cruza renglones; los links y el código se dejan como están. Se pueden combinar: `*_negrita y cursiva_*`.

### Atajos de teclado

En Mac, Cmd en lugar de Ctrl. Seleccioná el texto (o dejá el cursor sobre una palabra) y usá:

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

Si el texto ya tiene el formato, el atajo lo quita; sin selección deja el par de símbolos con el cursor en el medio; con varios renglones, se aplica a cada uno. Se deshacen con Ctrl + Z. Los campos de nombres, links, acordes y el cuadro de importación de WhatsApp no usan formato. En el celular no hay atajos: escribí los símbolos.

### Editar y borrar

Arrastrá la nota hacia la izquierda (dedo, mouse apretado o dos dedos en el trackpad) y se revelan ✕ *Borrar* y ✎ *Editar*; también están en el menú ⋯. Con teclado, tabulá hasta los íconos. Solo una queda abierta a la vez: tocar afuera o Esc la cierra.

**Borrar** es inmediato y muestra «Deshacer», que devuelve la nota con sus audios e imagen; pasados unos 10 minutos se descarta del todo. **Editar** abre un diálogo según el tipo de nota: texto, canción o link.

### Menú de cada nota y recordatorios

Clic derecho sobre una nota u objetivo (en el celular, mantenerlo apretado un instante; el menú queda abierto hasta que toques afuera) abre **Copiar**, **Editar**, **Recordarme…** y **Eliminar**. **Recordarme…** ofrece «En 15 minutos», «En 1 hora», «Mañana 9:00», «En una semana» u «Otro momento». Los pendientes se ven en una franja arriba; para recibirlos con la app cerrada, ver [Recordatorios y avisos](recordatorios.md).

## Inicio

### Objetivos

Todo lo que guardes en la carpeta Objetivos (o sus subcarpetas) es una tarea con casillero. En Inicio, cada lista muestra hasta 6 ítems, los pendientes primero, con «Ver las N» para abrir la carpeta y un campo para agregar. **Diarios** cuenta los pendientes y lo completado hoy, y la fecha de Inicio resume cuántos cumpliste.

Para que una frase caiga en la lista correcta usá el tag o el menú ⋯. Sin tag se reparten por palabras clave: «hoy» o «todos los días» → Diarios; «este año» → De año; amigos, familia o cumpleaños → Sociales; «comprarme», «ahorrar» o «auto» → Materiales; el resto, Extras.

**Ordenar objetivos.** En Inicio, arrastrá un objetivo hacia arriba o abajo dentro de su lista; una línea marca dónde va a caer. En el celular se arrastra desde el agarre (los seis puntos) a la derecha de cada objetivo, y desde el teclado con **Alt + ↑ / ↓** sobre el objetivo. **Ctrl + Z** deshace el último cambio de orden y **Ctrl + Y** (o Ctrl + Shift + Z) lo rehace; en el celular, el aviso «Orden cambiado» tiene **Deshacer**. El orden queda guardado y los objetivos nuevos se suman arriba. Para sumar un objetivo a Hoy no hay botón: arrastralo hasta la tarjeta Hoy (en el celular, desde el agarre).

### Hábito de 21 días

Una línea chica al pie de la tarjeta de Hoy, con su avance («8/21»). Tocala para elegir el hábito, el primer día y cuándo cuenta un día: «Cuando completo mis objetivos del día» o «Lo marco yo». Si se corta la racha, la app avisa y podés **Reiniciar desde hoy**; al cumplir los 21 días queda «Hábito creado».

## Secciones

### Música

**Canciones.** Cada una tiene nombre, letra, acordes, una calificación de 1 a 7 (números, discretos; tocá el mismo número para quitarla) y hasta 10 audios con nombre propio.

- En el celular no hay una lista en caja: arriba de la canción hay una barra con ‹ y › (o deslizá la canción hacia los costados) y, al tocarla, se abre una hoja desde abajo con todas las canciones y el buscador **abajo**, a mano del pulgar. Al elegir una, se cierra.
- En la compu la lista de canciones se queda a la vista al bajar, junto a los acordes, y entra completa en pantalla.
- Las canciones que están dentro de un álbum no aparecen en la lista general: se ven y se editan desde el álbum.
- **Buscar y ordenar:** el único filtro es el buscador (por título o por letra) y el único orden es el tuyo: no hay selector. Cada canción muestra ▲ y ▼ para subirla o bajarla (o **Alt + ↑ / ↓** con la canción enfocada). El orden queda guardado y el aviso «Orden cambiado» tiene **Deshacer**. Las canciones nuevas van al final.
- El **traste** (o capo) figura arriba, dentro del cuadro de acordes.
- Al editar, la letra y los acordes crecen solos para mostrar todo el texto; y si el teclado tapa el formulario, el cuadro se acomoda sobre el teclado.

- Los acordes quedan a la derecha de la letra y se quedan fijos al bajar. Sin acordes, la letra usa todo el ancho.
- Con más de un audio, bajo el título hay un botón por audio (nombre y duración); suena uno solo a la vez.
- En **Nueva canción** y **Editar**, la sección **Audios** permite **Grabar** (micrófono del navegador) o **Subir archivos** (varios a la vez). Cada audio puede pesar hasta 20 MB; si no entra, la app avisa.
- Todo se aplica al tocar **Guardar**. Si un audio falla, la canción igual se guarda y un aviso cuenta cuál no se subió.
- **Subir audios** (arriba, en Música) sube varios archivos: cada uno se crea como canción nueva o se suma como otro audio de una que ya tengas. Muestra progreso, reintenta los que fallen y no repite canciones.
- Las notas que ya tenías en Música se completan solas al editarlas: el primer renglón pasa a ser el nombre, la línea de acordes va a Acordes y el resto a Letra.

**Álbumes y EPs.** Sección propia arriba de la lista. **Nuevo álbum** pide nombre y, si querés, descripción y portada; cada tarjeta muestra la portada y la cantidad de canciones. Una canción se asigna desde su ficha (selector **Álbum**). En el celular, deslizá sobre la ficha para pasar a la siguiente o anterior.

**Barras sueltas.** El botón junto a *Nueva canción* abre un panel con las barras que se te ocurren sin contexto: a la derecha en pantalla ancha, como hoja en el celular. Se escribe con Enter (Shift+Enter baja de línea) y cada barra se copia, edita y borra. Con `#barra` caen ahí directo. No se mezclan con la lista de canciones ni con su contador, pero salen en la búsqueda.

### Studio

Aparte de Memo, en `/studio`, para armar maquetas con varias pistas (guitarra, segunda guitarra, voz principal, coros y percusión) grabadas con el micrófono de la compu. En Música, el botón **Studio** lo abre (en pantallas grandes) y también se puede instalar como su propia app desde el navegador.

- **Primera vez.** Tres pasos: permitir el micrófono, ponerse auriculares con cable y **Medir** el retraso. Para medir, acercá un auricular al micrófono: Studio hace sonar cuatro clics, escucha cuánto tardan en volver y acomoda cada toma en su lugar. Si no los oye, usa el valor del navegador; el **ajuste fino** de ±5 ms corrige a mano. Se puede repetir desde la barra de abajo.
- **Sin filtros.** Studio apaga la cancelación de eco, la reducción de ruido y el volumen automático: están pensados para llamadas y le cambian el sonido a la guitarra y a la voz.
- **Grabar.** Armá una pista (tecla `1` a `9`) y apretá `R`. Con la cuenta de 4 y el metrónomo (solo suenan mientras grabás), las pistas que ya tenés suenan de fondo. Cada toma queda en su pista, donde empezaste; `Espacio` reproduce y pausa.
- **Editar.** Arrastrá una toma para moverla, `D` la divide en el cabezal, `Supr` la borra, `L` repite la elegida, `+` y `−` acercan y alejan, y `Ctrl Z` / `Ctrl Y` deshacen y rehacen. `?` muestra todos los atajos; mientras grabás solo funcionan `Espacio` y `R`.
- **Guardado.** Las maquetas y sus tomas se guardan en el navegador de esa compu (no en la base de datos), así que tus audios no viajan hasta que los exportás.
- **Exportar.** `Ctrl E` mezcla todo en estéreo y lo manda a una canción de Memo (o crea una nueva en Música) como un audio nuevo llamado «Maqueta N · día y hora», sin tocar los audios que ya tenga. También se puede descargar un MP3 o un WAV. Memo guarda hasta 10 audios por canción.
- Studio comparte la contraseña de Memo. En pantallas angostas muestra un aviso: necesita lugar para las pistas.

### Links

La primera vez que se muestra un link, el servidor lee la página y trae título, descripción e imagen. **Editar** permite cambiar título y descripción (solo en la app), subir o quitar la imagen y **Traer de nuevo desde el sitio**. Si el sitio no da datos (Instagram y varios más bloquean esto) se ve una letra de color y se completa a mano.

**Colecciones** funcionan como las carpetas de guardados de Instagram: **Nueva colección** crea una (por ejemplo «Recetas»), con la foto del último link que tenga imagen y la cantidad de links. Al abrirla ves solo sus links, y el campo para pegar uno nuevo lo guarda ahí. **Todo lo guardado** junta todos los links. **Mover** pasa un link a otra colección o lo saca; **Editar colección** cambia nombre y color, o la elimina (sus links vuelven a Links). Una colección puede tener contraseña (se pone al crearla); queda «Bloqueada», sin foto ni cantidad.

### Eventos

Calendario del mes con el nombre de cada evento sobre su color (hasta 3 por día; en el celular, un punto de color), botón **Hoy** y paneles «Hoy» y «Próximos» (filtros Todos / Con hora / Sin hora; tocá un día para ver solo ese). Reúne toda nota con fecha, esté en la carpeta que esté: las de otra carpeta dicen «Detectado de una nota» y enlazan a su origen. **Evento** crea uno con título, fecha y hora opcional.

Con [Google Calendar](google-calendar.md) conectado, al final hay una línea con el estado y los botones **Sincronizar** y **Ajustes**.

### Gastos

Una tarjeta por servicio (nombre, monto, día del mes en que se cobra, en pesos o dólares), editables y pausables. Arriba, **Se va apenas ingresa** suma lo que se cobra por mes y, con tu ingreso cargado (**Cambiar ingreso**), cuánto te queda libre y cuál es el próximo cobro. **Fantasmas** son secciones con cuadros sueltos que armás con **Nueva sección** (por ejemplo «Para este año»): tienen su propia suma y no cuentan en el total mensual. Los montos son a mano; no hay conexión con bancos.

**Pagado este mes:** cada servicio activo tiene una casilla abajo a la derecha. Al marcarla se tacha y arriba dice «Pagaste N de M este mes». La marca se reinicia sola al empezar el mes siguiente (el servicio y sus datos no se tocan); un servicio solo se elimina desde **Editar → Eliminar** con confirmación. Marcar un pago no cambia los totales.

### Proyectos

Una carpeta por cliente, con sus reuniones adentro. La pantalla principal muestra una tarjeta por cliente (reuniones, fecha de la última, cuántas tienen brief), las «Reuniones recientes» y «Sin cliente» para lo que llegó con `#proyecto` sin nombre de cliente. **Agregar cliente** y **Editar cliente** (renombrar, color, contraseña, borrar; las reuniones no se borran).

**La reunión** se abre como página: título, fecha, **Transcripción** y dos lados del brief. **Lado A** es lo que pidió el cliente, casi textual; **Lado B** es lo que conviene revisar o confirmar antes de avanzar (pedidos ambiguos, cosas que dependen del contexto, riesgos).

- **Transcripción:** pegás el texto o **Importar archivo** (también arrastrando): .txt, .md, .srt y .vtt de hasta 3 MB; en subtítulos se sacan números y horas y quedan los nombres de quien habla. Si ya había una, la app pregunta si reemplazarla o agregar al final.
- **Guardado automático** mientras escribís. Sin internet queda como borrador en el dispositivo y al reabrir la app ofrece **Recuperar** o **Descartar**.
- **Armar prompt para la IA:** abre el prompt ya armado (cliente, reunión, fecha, transcripción y, si querés, los briefs anteriores) con su tamaño aproximado. **Copiar prompt**, lo pegás en la IA que uses, pegás la respuesta en el segundo cuadro y **Cargar en la reunión** separa «Lado A» y «Lado B».
- **Editar plantilla** cambia el texto base para todos los clientes. Se reemplazan `{{cliente}}`, `{{reunion}}`, `{{fecha}}`, `{{transcripcion}}`, `{{lado_a}}`, `{{lado_b}}`, `{{anteriores}}` y `{{brief_actual}}`; **Usar la original** vuelve al texto de fábrica.
- **Generar con Gemini / Grok:** con `GEMINI_API_KEY` (o `XAI_API_KEY`) cargada, ese mismo prompt se manda a la IA y la respuesta se carga sola. Sin clave, la app no llama a ninguna IA.
- **Brief automático:** al importar un archivo o pegar una transcripción larga (300 caracteres o más), si hay IA configurada y los dos lados están vacíos, el brief se genera solo. Corre en el servidor: podés salir de la pantalla o cerrar la app y, cuando vuelvas, el brief ya está cargado (o el motivo del error). Nunca pisa un brief que ya tiene texto, y se puede deshacer desde el aviso. Si cambiás la transcripción después, generalo de nuevo con el botón.
- La plantilla de fábrica pide listas cortas y casuales, de hasta 8 puntos por lado. Si ya habías editado la plantilla, **Usar la original** carga la nueva.

Una nota con `#proyecto` y el nombre de un cliente cae en su carpeta como reunión.

### Redes

Siete lugares, con pestañas arriba:

- **Ideas:** una lista por plataforma (Instagram, LinkedIn, Portfolio) con casillero **Publicada**. Al tildarlo pasa de «Por publicar» a «Publicadas». Las ideas nunca cuentan como tareas y la app no publica nada. Lo que guardes sin plataforma va a «Sin plataforma».
- **Identidad:** bio, tono y lo que querés transmitir, como tarjetas.
- **Referentes:** cuentas que te inspiran; con un link se ve con vista previa (si el sitio la bloquea, se completa a mano).
- **Seguimiento:** una tarjeta por plataforma con el último número, la variación, un gráfico y el formulario **Registrar** (seguidores en Instagram y LinkedIn, visitas en Portfolio). Un valor por plataforma y día: registrar otro el mismo día lo reemplaza. Los números se cargan a mano.
- **Observaciones:** qué pasó cuando los números se movieron.
- **Por mejorar:** lista de cambios con casilleros; son tareas y cuentan en pendientes.

### Médico Clínico

Cada disciplina es una pestaña con sus notas, turnos y preguntas. **Agregar disciplina** crea una nueva y **Editar disciplina** la renombra, recolorea, mueve o elimina (las notas no se borran). Una nota con `#medico cardiología …` o un turno como «turno cardiología el 3/12 a las 10hs» cae sola en la disciplina cuyo nombre aparezca en el texto (si hay varias, gana el más largo).

**Historial de consultas:** dentro de cada disciplina, una consulta agrupa las notas y preguntas que llevabas, la **Respuesta** que te dieron y el turno vinculado. Si desvinculás el turno, o ya no existe, las notas vuelven a pendientes.

### Psicóloga

Arriba se destaca lo siguiente por hacer: el ejercicio pendiente más antiguo y, si no hay, el tema más antiguo por charlar (tocalo para abrirlo), junto con cuántos temas y ejercicios quedan. Abajo, notas, temas a charlar y ejercicios (con casillero) y mensajes para copiar. Al tildar un ejercicio pasa a **Ejercicios completados**; si lo destildás, vuelve. Los temas funcionan igual (**Agregar tema**, **Temas charlados**).

Tocá un ejercicio o tema y se abre como página propia, con espacio para **notas internas**: cada una puede llevar una foto (se achica a 1280 px, máx. 2 MB) y un link con vista previa. Lo que escribís queda como borrador en el dispositivo hasta **Guardar nota** (o Ctrl/Cmd + Enter). Las notas internas no aparecen en la búsqueda ni en los conteos y heredan la contraseña de la carpeta. Necesitan conexión.

### Frases sueltas

Dos listas: **Por revisar** y **Revisadas** (en el celular, dos pestañas). Cada tarjeta tiene **Desarrollar** (escribir tu reflexión), **Mover a…** (carpetas sugeridas) y **Marcar revisada**, con «Deshacer». La reflexión se ve en la tarjeta y la búsqueda también la encuentra.

## Organización

### Carpetas

El **+** de la barra lateral abre «Nueva carpeta»: nombre, ubicación (raíz, otra carpeta o subcarpeta), color propio o heredado y, si querés, contraseña. El ⋯ del encabezado permite renombrar, cambiar color, mover o eliminar (las notas no se borran: quedan sin carpeta).

### Carpetas con contraseña

Mínimo 4 caracteres, no se puede cambiar después. Mientras esté bloqueada, sus notas no aparecen en la búsqueda ni en los conteos ni se envían a Google Calendar, y al entrar ves «Carpeta protegida». Se desbloquea 8 horas en ese navegador, o hasta tocar *Bloquear carpetas*. Ver el alcance real en [Seguridad y límites](seguridad-y-limites.md).

### Barra del mes y barra lateral

La barra del mes cuenta con la hora de Argentina, se actualiza cada minuto y marca los cuartos (25 %, 50 %, 75 %). En pantallas grandes, el botón de la izquierda del encabezado reduce la barra lateral a íconos. La carpeta abierta se marca con un fondo suave de su color. Médico Clínico no despliega sus disciplinas (se cambian con sus pestañas) y Objetivos no está en la barra lateral.

## La app

### En el celular

Abajo flota una barra con Inicio y dos lugares que podés cambiar: por defecto, Eventos y Buscar. **Mantené apretado** cualquiera de los dos y elegí Buscar o cualquier sección; si elegís una que ya está en la barra, se intercambian. **Restablecer barra** vuelve a Eventos y Buscar. La elección se recuerda en cada dispositivo. El botón **+** despliega las secciones que no están en la barra y **Nueva nota** (Inicio ya no repite las secciones en recuadros; **Nueva carpeta** está al pie); en Inicio, el botón de al lado abre el historial de objetivos.

### Sin conexión

Con internet, la app va guardando en el dispositivo lo que ves y, en segundo plano, también las demás carpetas (notas, canciones, reuniones, objetivos, gastos, links y recordatorios). Sin internet podés recorrerlo todo: aparece «Sin conexión» y se muestra lo último guardado. Podés escribir notas nuevas: quedan «Sin enviar» y se mandan solas al volver internet. Cuando vuelve el wifi o los datos, la app se actualiza sola, sin que toques nada.

Requieren conexión: editar, mover o borrar, guardar canciones con audio o imágenes de links, escribir notas internas y escuchar audios (no se guardan en el dispositivo). Al bloquear las carpetas o salir, se borra lo guardado en el dispositivo.

### Actualización

La app consulta de a un pedido por cambio de sección y se refresca sola cada minuto mientras la usás. Tras 3 minutos sin tocarla deja de consultar hasta que vuelvas, así la base de Neon puede descansar.
