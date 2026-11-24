import './env';
import { call } from '../src/lib/telegram';

const base = process.argv[2]?.replace(/\/$/, '');
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!base || !base.startsWith('https://')) {
  console.error('Uso: npm run telegram:webhook -- https://tu-app.vercel.app');
  process.exit(1);
}
if (!secret) {
  console.error('Falta TELEGRAM_WEBHOOK_SECRET en .env.local');
  process.exit(1);
}
await call('setWebhook', { url: `${base}/api/telegram`, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true });
await call('setMyCommands', {
  commands: [
    { command: 'hoy', description: 'Eventos de las próximas 48 hs' },
    { command: 'pendientes', description: 'Tareas sin completar' },
    { command: 'ayuda', description: 'Cómo usar el bot' },
  ],
});
console.log(`Webhook configurado: ${base}/api/telegram`);
