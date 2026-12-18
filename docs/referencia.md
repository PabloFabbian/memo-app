# Referencia

[← Volver al README](../README.md)

## Variables de entorno

Se cargan en Vercel (Settings → Environment Variables) y, para desarrollo, en `.env.local`. Hay un modelo en `.env.example`.

| Variable | Obligatoria | Para qué |
|---|---|---|
| `DATABASE_URL` | sí (en producción) | Conexión a Neon |
| `SESSION_SECRET` | sí (en producción) | Firma las cookies de carpetas desbloqueadas y de sesión |
| `APP_PASSWORD` | recomendada | Contraseña global de la web |
| `NEXT_PUBLIC_APP_NAME` | no | Nombre visible (por defecto "Memo") |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | para Google Calendar | Contenido completo del archivo JSON de la cuenta de servicio |
| `GOOGLE_CALENDAR_ID` | para Google Calendar | Calendario a sincronizar (tu correo de Google, para el principal) |
| `GEMINI_API_KEY` | para la IA | Clave de Google AI Studio (tiene plan gratis); habilita **Generar con Gemini** y el brief automático. Si también hay clave de xAI, se usa esta |
| `GEMINI_MODEL` | no | Modelo de Gemini (por defecto `gemini-3.5-flash`) |
| `GEMINI_BASE_URL` | no | Dirección de la API de Gemini (por defecto `https://generativelanguage.googleapis.com/v1beta`) |
| `XAI_API_KEY` | para la IA | Clave de xAI (prepago, sin plan gratis); habilita **Generar con Grok** si no hay clave de Gemini |
| `XAI_MODEL` | no | Modelo de Grok (por defecto `grok-4.3`) |
| `XAI_BASE_URL` | no | Dirección de la API de xAI (por defecto `https://api.x.ai/v1`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | para avisos al celular | Claves de las notificaciones (`npm run push:keys`) |
| `CRON_SECRET` | para avisos al celular | Contraseña del disparador `/api/reminders/run` |
| `TELEGRAM_BOT_TOKEN` | no | Solo para escuchar notas de voz viejas de Telegram |
| `MN_DB` | no | `pglite` fuerza la base local aunque haya `DATABASE_URL` |

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compila y sirve en modo producción |
| `npm test` | Tests (lógica y base de datos) |
| `npm run typecheck` | Verifica tipos |
| `npm run db:migrate` | Crea tablas en la base de `DATABASE_URL` (opcional: se hace sola) |
| `npm run push:keys` | Genera las claves de los avisos y el `CRON_SECRET` |
| `npm run demo` | Levanta la app en http://localhost:3100 con una base aparte (`.data/demo`) |
| `npm run demo:seed` | Carga datos de ejemplo en la demo (solo contra `localhost`) |

## Estructura del proyecto

```
src/app            páginas y rutas de la API
src/components     interfaz (feed, barra lateral, diálogos, temas)
src/lib            clasificador, fechas, acordes, importador de WhatsApp, base de datos, vistas y carga de estado
src/lib/gcal       Google Calendar: cliente de la API, conversión nota ↔ evento y sincronización
src/studio         Studio: motor de audio, estado del editor, pantallas y estilos (se puede sacar a otro proyecto)
src/proxy.ts       contraseña global opcional
public/sw.js       service worker (modo sin conexión y audios compartidos desde el celular)
public/studio      procesador de audio que Studio carga en el navegador
tests              tests con Vitest
scripts            migración, claves de avisos y demo con datos de ejemplo
docs               guías y capturas
```

Dónde está cada cosa:

- Temas: `src/app/globals.css` (variables CSS) y `src/lib/themes.ts`.
- Carpetas iniciales: `src/lib/seed.ts`. Reglas de clasificación: `src/lib/classify.ts`.
- Formato de texto: lectura en `src/lib/format.ts`, atajos en `src/lib/formatEdit.ts` y `src/components/FormatKeys.tsx` (para que un campo no los use, agregale `data-plain`); dibujo en `src/components/Rich.tsx`.
- Redes: `src/lib/redes.ts`, `src/components/RedesView.tsx` y `Metrics.tsx`.
- Proyectos: `src/lib/proyectos.ts`, `ProyectosView.tsx`, `Reunion.tsx`, `PromptDialog.tsx`; guardado automático en `src/lib/client/useDoc.ts`.
- Links y colecciones: `src/components/LinksView.tsx`; qué subcarpetas despliega la barra lateral: `src/lib/sidebar.ts`.
- Audios: `src/lib/audios.ts`, `SongPlayer.tsx` y `NoteEditor.tsx`.
- Studio: rutas en `src/app/studio` (página y manifest propio); cuentas puras de audio en `src/studio/engine` y `src/studio/model.ts`; grabación y reproducción en `engine/capture.ts`, `transport.ts` y `mic.ts`; estado del editor en `controller.ts`; pantallas en `src/studio/screens` y `editor`; envío a Memo en `memo.ts`.
- Notas internas de ejercicios: `src/lib/entries.ts` y `src/components/Exercise.tsx`.
- Notas de voz viejas de Telegram: `src/lib/telegramVoice.ts`.
