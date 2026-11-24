import './env';
import { migrate } from '../src/lib/db';

await migrate();
console.log('Base de datos lista.');
process.exit(0);
