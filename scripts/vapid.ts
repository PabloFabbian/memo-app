import { createECDH, randomBytes } from 'node:crypto';

const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
const secret = ecdh.getPrivateKey();
const privateKey = Buffer.concat([Buffer.alloc(32 - secret.length), secret]);

console.log('Cargá estas variables en Vercel (Settings > Environment Variables) y en .env.local si querés probar en tu máquina:\n');
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString('base64url')}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey.toString('base64url')}`);
console.log('VAPID_SUBJECT=mailto:tu@email.com');
console.log(`CRON_SECRET=${randomBytes(24).toString('hex')}`);
console.log('\nLa clave privada y CRON_SECRET son secretas: no las compartas ni las subas al repositorio.');
