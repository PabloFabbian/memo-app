import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = join(process.cwd(), '.next', 'static');
const files = [];

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (!name.endsWith('.map') && name !== 'precache.json') files.push(`/_next/static/${relative(root, full).split(sep).join('/')}`);
  }
};

walk(root);
files.sort();
const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 16);
writeFileSync(join(root, 'precache.json'), JSON.stringify({ version, files }));
console.log(`precache: ${files.length} archivos, versión ${version}`);
