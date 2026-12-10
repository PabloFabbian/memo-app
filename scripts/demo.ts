import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const port = process.env.DEMO_PORT?.trim() || '3100';

const cleared = [
  'DATABASE_URL',
  'APP_PASSWORD',
  'TELEGRAM_BOT_TOKEN',
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_CALENDAR_ID',
  'XAI_API_KEY',
  'XAI_MODEL',
  'XAI_BASE_URL',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  'CRON_SECRET',
];

const env: NodeJS.ProcessEnv = {
  ...process.env,
  MN_DB: 'pglite',
  MN_PGLITE_DIR: '.data/demo',
  NEXT_PUBLIC_APP_NAME: 'Mis notas',
  SESSION_SECRET: 'demo-session-secret-only-for-local-use',
};
for (const name of cleared) env[name] = '';

const next = createRequire(import.meta.url).resolve('next/dist/bin/next');

console.log(`Demo en http://localhost:${port}`);
console.log('Base local aparte en .data/demo, sin Neon, Google, push ni IA. Para llenarla con datos de ejemplo: npm run demo:seed');

const child = spawn(process.execPath, [next, 'dev', '-p', port], { stdio: 'inherit', env });

child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
