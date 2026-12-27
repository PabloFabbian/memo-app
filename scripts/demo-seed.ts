import { crc32, deflateSync } from 'node:zlib';

type Json = Record<string, any>;

const args = process.argv.slice(2);
const force = args.includes('--force');
const target = new URL(args.find((a) => !a.startsWith('--')) ?? process.env.DEMO_URL ?? 'http://localhost:3100');

if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
  console.error('Por seguridad, el seed de demo solo corre contra tu propia compu (localhost).');
  process.exit(1);
}

const base = target.origin;

async function call(path: string, method = 'GET', body?: unknown, type = 'application/json'): Promise<Json> {
  const payload = body === undefined ? undefined : Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body);
  const res = await fetch(base + path, { method, headers: payload === undefined ? {} : { 'content-type': type }, body: payload });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 160)}`);
  return text ? (JSON.parse(text) as Json) : {};
}

const AR = 'America/Argentina/Buenos_Aires';
const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: AR }).format(new Date());
const [ty, tm, td] = todayKey.split('-').map(Number);

const dayKey = (offset: number): string => new Date(Date.UTC(ty, tm - 1, td + offset)).toISOString().slice(0, 10);
const at = (offset: number, hour: number, minute = 0): string => new Date(Date.UTC(ty, tm - 1, td + offset, hour + 3, minute)).toISOString();
const ago = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();

function png(size: number, from: [number, number, number], to: [number, number, number]): Buffer {
  const rows: Buffer[] = [];
  const center = size / 2;
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x += 1) {
      const t = (x + y) / (2 * size);
      const dist = Math.hypot(x - center, y - center) / size;
      const ring = Math.abs(dist - 0.27) < 0.035 ? 0.35 : dist < 0.12 ? 0.22 : 0;
      for (let c = 0; c < 3; c += 1) {
        const value = from[c] + (to[c] - from[c]) * t;
        row[1 + x * 3 + c] = Math.round(value + (255 - value) * ring);
      }
    }
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const stats = (await call('/api/state')) as Json;
if (!force && Number(stats.stats?.total ?? 0) > 0) {
  console.error('Esta base ya tiene notas. Para no mezclar datos, el seed no corrió. Si querés cargarlo igual: npm run demo:seed -- --force');
  process.exit(1);
}

await call('/api/onboarding', 'POST', { skip: true });

const folderList = (await call('/api/folders')) as Json;
const keyed = new Map<string, number>();
for (const f of (folderList.folders ?? folderList) as Json[]) if (f.key) keyed.set(String(f.key), Number(f.id));
const folder = (key: string): number => {
  const id = keyed.get(key);
  if (id === undefined) throw new Error(`Falta la carpeta ${key}`);
  return id;
};

let counter = 0;
async function note(body: string, key: string | null, minutes = counter * 7 + 5, extra: Json = {}): Promise<number> {
  counter += 1;
  const res = await call('/api/notes', 'POST', { clientId: `demo-${counter}`, body, folderId: key === null ? null : folder(key), createdAt: ago(minutes), ...extra });
  return Number(res.note.id);
}
const patch = (id: number, body: Json) => call(`/api/notes/${id}`, 'PATCH', body);

for (const body of ['Tomar 2 litros de agua', 'Caminar 30 minutos', 'Leer 20 páginas', 'Estudiar inglés 15 minutos', 'Meditar 10 minutos']) {
  await note(body, 'objetivos.diarios');
}
for (const body of ['Ahorrar para una bicicleta nueva', 'Comprar un escritorio de pie', 'Renovar el celular']) await note(body, 'objetivos.materiales');
for (const body of ['Organizar un asado con amigos', 'Llamar a los abuelos los domingos', 'Ir al cine con amigos']) await note(body, 'objetivos.sociales');
for (const body of ['Terminar el curso de fotografía', 'Viajar a la costa en verano', 'Correr una carrera de 10k']) await note(body, 'objetivos.anuales');
for (const body of ['Ordenar el escritorio', 'Cocinar para toda la semana']) await note(body, 'objetivos.semanales');
await note('Revisar los gastos del mes', 'objetivos.mensuales');
await note('Aprender a hacer pan', 'objetivos.extras');

const diarios = (await call(`/api/notes?folder=${folder('objetivos.diarios')}&limit=20`)).notes as Json[];
const byBody = (text: string): number => Number(diarios.find((n) => n.body === text)?.id);
await patch(byBody('Tomar 2 litros de agua'), { done: true });
for (const text of ['Caminar 30 minutos', 'Leer 20 páginas', 'Estudiar inglés 15 minutos']) await call('/api/picks', 'POST', { noteId: byBody(text) });

await call('/api/habit', 'PUT', { start: dayKey(-9), name: 'Leer 20 páginas', mode: 'manual' });
for (const offset of [-9, -8, -7, -5, -4, -3, -2, -1]) await call('/api/habit/day', 'PUT', { day: dayKey(offset), marked: true });

async function event(title: string, offset: number, hour?: number, minute = 0, key = 'eventos'): Promise<number> {
  const id = await note(title, key);
  await patch(id, { eventAt: at(offset, hour ?? 12, minute) });
  return id;
}

await event('Taller de fotografía', -5, 18);
await event('Cena con amigos', -2, 21);
await event('Reunión de equipo', 1, 10, 30);
await event('Turno con el odontólogo', 2, 16);
await event('Cumpleaños de Sofi', 4, 21);
await event('Clase de yoga', 6, 19);
await event('Entrega del informe', 9, 18);
await event('Recital en el parque', 11, 20, 30);
await event('Cena de fin de año', 16, 21);
await event('Vacaciones en la costa', 19, 8);

const songs: { title: string; chords: string; lyrics: string; rating: number; fret?: number }[] = [
  { title: 'Camino de tierra', chords: 'Am F C G', lyrics: 'Salgo temprano con el sol a la espalda\nel mate en la mano, la ruta es mi plan\nno llevo apuro, no llevo mapa\nel camino de tierra me sabe llevar', rating: 5 },
  { title: 'Luz de agosto', chords: 'C G Am F (x2)\nDm G C', lyrics: 'Entra la luz de agosto por la persiana\nlas cosas se ven distintas a esta hora\nel café se enfría mientras pienso en nada\ny el día se acomoda sin pedir permiso', rating: 4, fret: 2 },
  { title: 'Después de la lluvia', chords: 'Em C G D', lyrics: 'Después de la lluvia la calle respira\nhuele a tierra y a pan recién hecho\nse asoma un vecino y saluda de lejos\nel mundo vuelve a su lugar', rating: 3 },
  { title: 'Postales', chords: 'D A Bm G', lyrics: 'Te escribo desde un pueblo que no sale en el mapa\ntiene una plaza, un kiosco y un sol que no se rinde\nguardé la tarde en una postal sin sello\npara dártela cuando vuelva', rating: 4 },
  { title: 'Ventana al sur', chords: 'Am Dm E Am', lyrics: 'Desde esta ventana se ve todo el sur\nlos techos, las antenas, el cielo gris azul\ny yo, con la guitarra, contando los trenes\nque pasan sin avisar', rating: 5, fret: 3 },
  { title: 'Cuatro estaciones', chords: 'G Em C D', lyrics: 'Primavera de apuro, verano sin sombra\notoño que cruje debajo del pie\ninvierno de mantas y mate caliente\nel año se cuenta de a uno por vez', rating: 3 },
];
const songIds: number[] = [];
for (const [i, s] of songs.entries()) {
  songIds.push(await note('', 'musica', 120 + i * 40, { song: { title: s.title, chords: s.chords, lyrics: s.lyrics, rating: s.rating, ...(s.fret ? { fret: s.fret } : {}) } }));
}
const albums = async (name: string, description: string, ids: number[], from: [number, number, number], to: [number, number, number]) => {
  const list = (await call('/api/albums', 'POST', { name, description })).albums as Json[];
  const id = Number(list.find((a) => a.name === name)?.id);
  await call(`/api/albums/${id}/songs`, 'PUT', { noteIds: ids });
  await call(`/api/albums/${id}/image`, 'PUT', png(256, from, to), 'image/png');
};
await albums('Primeras grabaciones', 'Demos caseras grabadas con el celular', songIds.slice(0, 3), [238, 90, 71], [250, 170, 96]);
await albums('EP Verano', 'Cuatro temas para escuchar al aire libre', songIds.slice(3, 5), [31, 140, 160], [120, 200, 170]);
for (const line of ['cada ruta tiene su propia canción', 'el silencio también marca el compás', 'llevo el verano guardado en un bolsillo']) await note(line, 'musica.barras');

const phrases = [
  'Lo simple también es una decisión',
  'Hoy alcanza con empezar',
  'Primero lo chico, después lo perfecto',
  'No hace falta ver toda la escalera, solo el primer escalón',
  'Menos ruido, más foco',
  'La constancia le gana al talento cuando el talento no es constante',
];
const phraseIds: number[] = [];
for (const text of phrases) phraseIds.push(await note(text, 'frases'));
await patch(phraseIds[0], { reflection: 'Cuando dudo, elijo la opción que me complica menos y la hago bien.' });
await patch(phraseIds[1], { reflection: 'Abrir el archivo ya es la mitad del trabajo.', reviewed: true });
await patch(phraseIds[2], { reviewed: true });

const links = [
  { url: 'https://example.com/recetas/pan-de-masa-madre', title: 'Pan de masa madre para principiantes', description: 'Paso a paso, con tiempos de fermentación y cómo conservar el cultivo.', collection: 'Recetas', colors: [[224, 160, 60], [240, 210, 140]] as [number[], number[]] },
  { url: 'https://example.com/recetas/tarta-de-verduras', title: 'Tarta de verduras de estación', description: 'Una receta simple para aprovechar lo que hay en la heladera.', collection: 'Recetas', colors: [[120, 170, 90], [200, 225, 160]] as [number[], number[]] },
  { url: 'https://example.org/notas/habitos-pequenos', title: 'Hábitos pequeños que sí se sostienen', description: 'Cómo armar rutinas que duren más de una semana.', collection: null, colors: [[126, 91, 239], [190, 170, 250]] as [number[], number[]] },
  { url: 'https://example.org/diseno/tipografia-web', title: 'Tipografía en la web: guía práctica', description: 'Tamaños, interlineado y pares de fuentes que funcionan.', collection: null, colors: [[47, 125, 225], [150, 195, 245]] as [number[], number[]] },
  { url: 'https://example.net/viajes/costa-atlantica', title: 'Guía de la costa atlántica en verano', description: 'Playas, paradores y qué conviene reservar con tiempo.', collection: null, colors: [[30, 157, 176], [140, 220, 225]] as [number[], number[]] },
];
const collections = new Map<string, number>();
for (const link of links) {
  const id = await note(link.url, 'links');
  await patch(id, { link: { title: link.title, description: link.description } });
  await call(`/api/notes/${id}/image`, 'PUT', png(192, link.colors[0] as [number, number, number], link.colors[1] as [number, number, number]), 'image/png');
  if (link.collection) {
    if (!collections.has(link.collection)) {
      const made = await call('/api/folders', 'POST', { name: link.collection, parentId: folder('links'), color: null, password: null });
      const created = ((made.folders ?? made) as Json[]).find((f) => f.name === link.collection);
      collections.set(link.collection, Number(created?.id));
    }
    await patch(id, { folderId: collections.get(link.collection) });
  }
}

for (const text of ['Organizar mejor mi semana', 'Cómo manejo los cambios de rutina', 'Descanso y sueño']) await note(text, 'psicologa.temas');
const ejercicios: number[] = [];
for (const text of ['Registro diario de emociones', 'Caminata de 20 minutos sin celular', 'Escribir tres cosas que salieron bien']) ejercicios.push(await note(text, 'psicologa.ejercicios'));
await patch(ejercicios[1], { done: true });
for (const text of ['Hola, ¿podemos mover la sesión media hora más tarde?', 'Te paso lo que anoté para charlar.']) await note(text, 'psicologa.mensajes');
for (const text of ['Probar escribir antes de dormir', 'Anotar cuándo me cuesta arrancar el día']) await note(text, 'psicologa.notas');
await event('Próxima sesión', 3, 10, 0, 'psicologa');

await event('Control de rodilla', 8, 11, 0, 'medico.traumatologia');
const dolor = await note('Dolor leve al subir escaleras', 'medico.traumatologia');
const pregunta = await note('¿Puedo volver a correr?', 'medico.traumatologia');
await note('Llevar los estudios anteriores', 'medico.traumatologia');
await event('Turno con la nutricionista', 5, 9, 0, 'medico.nutricionista');
await note('Reducir el azúcar en el desayuno', 'medico.nutricionista');
await event('Limpieza dental', 12, 16, 0, 'medico.odontologia');
await call('/api/consultas', 'POST', { folderId: folder('medico.traumatologia'), scope: folder('medico.traumatologia'), noteIds: [dolor, pregunta] });
await call(`/api/consultas/items/${pregunta}?folder=${folder('medico.traumatologia')}`, 'PUT', { answer: 'Sí, de a poco y sin saltos las primeras semanas.' });
await call('/api/consultas', 'POST', { folderId: folder('medico.traumatologia'), scope: folder('medico.traumatologia'), day: dayKey(-21), title: 'Control anual' });

await call('/api/gastos/income', 'PUT', { income: 1450000 });
const expenses: Json[] = [
  { name: 'Alquiler', amount: 420000, currency: 'ARS', day: 5, color: '#E8833A' },
  { name: 'Expensas', amount: 65000, currency: 'ARS', day: 10, color: '#7E5BEF' },
  { name: 'Internet', amount: 32000, currency: 'ARS', day: 12, color: '#2F7DE1' },
  { name: 'Electricidad', amount: 28000, currency: 'ARS', day: 18, color: '#C99A1B' },
  { name: 'Gimnasio', amount: 38000, currency: 'ARS', day: 3, color: '#2FA866' },
  { name: 'Seguro del auto', amount: 54000, currency: 'ARS', day: 15, color: '#D9534F' },
  { name: 'Streaming', amount: 12, currency: 'USD', day: 21, color: '#B24FD9', url: 'https://example.com/pagar' },
  { name: 'Curso de inglés', amount: 25000, currency: 'ARS', day: 8, color: '#6B7280', paused: true },
];
for (const e of expenses) await call('/api/gastos', 'POST', { url: '', paused: false, ...e });
const created = (await call('/api/gastos')).expenses as Json[];
for (const name of ['Alquiler', 'Gimnasio', 'Expensas']) {
  const found = created.find((x) => x.name === name);
  if (found) await call(`/api/gastos/${found.id}`, 'PATCH', { paid: true });
}
const addBoard = async (key: string, section: string, tiles: Json[]) => {
  const board = await call('/api/boards/sections', 'POST', { folderId: folder(key), name: section });
  const sectionId = Number((board.sections as Json[]).find((s) => s.name === section)?.id);
  for (const tile of tiles) await call('/api/boards/tiles', 'POST', { sectionId, amount: null, currency: 'ARS', color: '', url: '', ...tile });
};
await addBoard('gastos', 'Para este año', [
  { name: 'Vacaciones', amount: 900000, currency: 'ARS', color: '#1E9DB0' },
  { name: 'Notebook nueva', amount: 1200, currency: 'USD', color: '#2F7DE1' },
  { name: 'Fondo de emergencia', amount: 500000, currency: 'ARS', color: '#2FA866' },
]);
await addBoard('proyectos', 'Recursos', [
  { name: 'Guía de estilo', url: 'https://example.com/guia-de-estilo' },
  { name: 'Carpeta compartida', url: 'https://example.com/carpeta-compartida' },
]);

const clients: { name: string; meetings: { title: string; offset: number; transcript: string; a: string; b: string }[] }[] = [
  {
    name: 'Cliente de ejemplo',
    meetings: [
      { title: 'Reunión de relevamiento', offset: -30, transcript: 'Quieren un sitio simple para mostrar sus servicios y recibir consultas. Hoy dependen de redes sociales y de mensajes directos.', a: 'Sitio con servicios, galería y formulario de contacto.', b: 'Definir estructura, textos y fotos disponibles.' },
      { title: 'Revisión de diseño', offset: -18, transcript: 'Les gustó la propuesta de colores. Piden agrandar el botón de contacto y sumar un mapa con la ubicación.', a: 'Botón de contacto más grande y mapa de ubicación.', b: 'Ajustar el diseño y preparar la versión móvil.' },
      { title: 'Entrega de la primera versión', offset: -6, transcript: 'Revisaron la primera versión online. Faltan los textos de la sección «Nosotros» y cargar las fotos definitivas.', a: 'Textos de «Nosotros» y fotos definitivas.', b: 'Cargar contenido y publicar en el dominio propio.' },
    ],
  },
  {
    name: 'Estudio Ejemplo',
    meetings: [
      { title: 'Primer contacto', offset: -12, transcript: 'Buscan renovar su portfolio y ordenar los casos de estudio por tipo de proyecto.', a: 'Portfolio con casos de estudio ordenados por tipo.', b: 'Elegir los cuatro proyectos a destacar.' },
      { title: 'Presupuesto y plazos', offset: -3, transcript: 'Se acordó trabajar en dos etapas: estructura y diseño primero, contenido después.', a: 'Dos etapas de entrega.', b: 'Enviar presupuesto y cronograma.' },
    ],
  },
];
for (const client of clients) {
  const made = await call('/api/folders', 'POST', { name: client.name, parentId: folder('proyectos'), color: null, password: null });
  const created = ((made.folders ?? made) as Json[]).find((f) => f.name === client.name);
  const clientId = Number(created?.id);
  for (const meeting of client.meetings) {
    const res = await call('/api/notes', 'POST', { clientId: `demo-meet-${counter += 1}`, body: meeting.title, folderId: clientId, createdAt: ago(60) });
    await call(`/api/notes/${res.note.id}/doc`, 'PUT', { transcript: meeting.transcript, sideA: meeting.a, sideB: meeting.b, heldOn: dayKey(meeting.offset) });
  }
}

const ideas: [string, string][] = [
  ['redes.instagram', 'Carrusel con tips de organización'],
  ['redes.instagram', 'Detrás de escena del proceso'],
  ['redes.instagram', 'Reel con el antes y después de un proyecto'],
  ['redes.linkedin', 'Post sobre lo aprendido en el último proyecto'],
  ['redes.linkedin', 'Compartir un caso de éxito'],
  ['redes.portfolio', 'Sumar una sección de testimonios'],
  ['redes.portfolio', 'Redactar el caso del proyecto reciente'],
  ['redes.identidad', 'Bio: diseño y desarrollo web para negocios chicos.'],
  ['redes.identidad', 'Tono: cercano, claro y sin vueltas.'],
  ['redes.referentes', 'Cuenta de ejemplo: @cuenta.ejemplo'],
  ['redes.mejorar', 'Actualizar la foto de perfil'],
  ['redes.mejorar', 'Ordenar los destacados'],
  ['redes.mejorar', 'Mejorar la descripción del portfolio'],
];
const ideaIds: number[] = [];
for (const [key, text] of ideas) ideaIds.push(await note(text, key));
await patch(ideaIds[0], { done: true });
const series: Record<string, number[]> = {
  instagram: [1204, 1211, 1219, 1230, 1246, 1258, 1271, 1290, 1304, 1322],
  linkedin: [512, 514, 519, 523, 530, 536, 541, 549, 555, 563],
  portfolio: [31, 28, 44, 52, 47, 63, 58, 71, 69, 84],
};
for (const [platform, values] of Object.entries(series)) {
  for (const [i, value] of values.entries()) await call('/api/redes/metrics', 'POST', { platform, value, day: dayKey(i - values.length + 1) });
}

await note('Comprar yerba y café', null);
await note('Llamar al electricista', null);
await note('Idea: una app para ordenar la heladera', null);
const dentist = await note('Sacar el turno con el dentista', null);
await call(`/api/notes/${dentist}/reminder`, 'PUT', { at: new Date(Date.now() + 3 * 3_600_000).toISOString() });
const parcel = await note('Retirar el paquete del correo', null);
await call(`/api/notes/${parcel}/reminder`, 'PUT', { at: at(1, 9) });

console.log(`Datos de ejemplo cargados en ${base}`);
