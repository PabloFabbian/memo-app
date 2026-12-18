# Memo | Tus notas, ordenadas solas

Una web de notas, tareas y recordatorios para una sola persona. Escribís una frase y la app decide dónde va. Además guarda música, gastos, proyectos y turnos médicos. Vive en tu propia base de datos y se instala en el celular como una app.

![Inicio](docs/screenshots/inicio-escritorio.png)

**Stack:** Next.js 16 · React 19 · Tailwind 4 · Neon (Postgres) · Vercel

## Cómo se usa

- **Escribís y listo.** «Turno traumatólogo el viernes 15:30» va a Médico Clínico y al calendario; «comprar yerba» queda como tarea; un link se guarda con su foto. Si se equivoca, lo movés con un toque.
- **Funciona sin internet.** Lo que escribís sin conexión se envía solo cuando vuelve.
- **Se instala como app** en el celular y la compu, con 6 temas a elección y una barra inferior que podés personalizar.
- **Studio para armar maquetas.** En `/studio` grabás guitarra, voz y coros en varias pistas con el micrófono de la compu y mandás la mezcla a una canción de Música.
- **Tu información es tuya:** contraseña global opcional y carpetas con contraseña.

## Un vistazo

<table>
<tr>
<td width="50%" valign="top"><b>Eventos</b><br>Las fechas se detectan solas y viajan a Google Calendar.<br><img src="docs/screenshots/eventos-escritorio.png" alt="Eventos"></td>
<td width="50%" valign="top"><b>Música</b><br>Letras, acordes, audios, álbumes y EPs.<br><img src="docs/screenshots/musica-escritorio.png" alt="Música"></td>
</tr>
<tr>
<td valign="top"><b>Gastos</b><br>Lo que se va apenas cobrás.<br><img src="docs/screenshots/gastos-escritorio.png" alt="Gastos"></td>
<td valign="top"><b>Proyectos</b><br>Clientes, reuniones, transcripción y brief.<br><img src="docs/screenshots/proyectos-escritorio.png" alt="Proyectos"></td>
</tr>
</table>

<p>
  <img src="docs/screenshots/inicio-movil.png" alt="Inicio en el celular" width="24%">
  <img src="docs/screenshots/menu-plus-movil.png" alt="Menú del botón +" width="24%">
  <img src="docs/screenshots/musica-movil.png" alt="Música en el celular" width="24%">
  <img src="docs/screenshots/eventos-movil.png" alt="Eventos en el celular" width="24%">
</p>

Las capturas salen de la demo, con datos inventados. Más en [docs/capturas.md](docs/capturas.md).

## Empezar

Necesitás Node 22 (o 20.12+).

```bash
npm install
npm run dev
```

Abrí http://localhost:3000. Sin `DATABASE_URL` usa una base local en `.data/` (no se sube a GitHub): alcanza para usar todo menos Google Calendar.

Para verla con datos de ejemplo, sin tocar tus notas:

```bash
npm run demo        # terminal 1: http://localhost:3100, base aparte en .data/demo
npm run demo:seed   # terminal 2: carga los datos de ejemplo
```

Para tenerla online (GitHub, Neon y Vercel, unos 15 minutos) seguí [Instalación y publicación](docs/instalacion.md).

## Guías

| Guía | Para qué |
|---|---|
| [Instalación y publicación](docs/instalacion.md) | Probarla, publicarla en Vercel, instalarla como app, usar tu propia copia |
| [Uso diario](docs/uso.md) | Cada sección explicada: tags, formato, música, eventos, gastos, proyectos… |
| [Google Calendar](docs/google-calendar.md) | Sincronizar tus eventos (opcional) |
| [Importar WhatsApp](docs/whatsapp.md) | Pasar tus chats como notas (opcional) |
| [Recordatorios y avisos](docs/recordatorios.md) | Notificaciones al celular con la app cerrada (opcional) |
| [Seguridad y límites](docs/seguridad-y-limites.md) | Qué protege y qué no; cosas que conviene saber |
| [Referencia](docs/referencia.md) | Variables de entorno, comandos y estructura del proyecto |

## Seguridad en una línea

Sin `APP_PASSWORD`, cualquiera que conozca la URL puede ver tus notas. Cargala en Vercel y redesplegá. Detalles en [Seguridad y límites](docs/seguridad-y-limites.md).
