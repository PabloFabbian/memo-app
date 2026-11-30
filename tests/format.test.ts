import { describe, expect, it } from 'vitest';
import { parseBlocks, parseInline, plainLine, stripMarks, type Block, type Inline } from '@/lib/format';
import { shortcutFor, toggleLines, toggleWrap, type Edit, type KeyLike } from '@/lib/formatEdit';

const show = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      if (n.t === 'text') return n.v;
      if (n.t === 'url') return `<${n.v}>`;
      if (n.t === 'code') return `{${n.v}}`;
      return `${n.t}(${show(n.c)})`;
    })
    .join('');

const inline = (text: string) => show(parseInline(text));

const shape = (blocks: Block[]): string[] =>
  blocks.map((b) => {
    if (b.t === 'pre') return `pre:${b.v}`;
    if (b.t === 'line') return `line:${show(b.c)}`;
    if (b.t === 'number') return `number${b.n}:${show(b.c)}`;
    return `${b.t}:${show(b.c)}`;
  });

const blocks = (text: string) => shape(parseBlocks(text));

describe('formato inline estilo WhatsApp', () => {
  it('negrita, cursiva y tachado', () => {
    expect(inline('*hola*')).toBe('b(hola)');
    expect(inline('_hola_')).toBe('i(hola)');
    expect(inline('~hola~')).toBe('s(hola)');
    expect(inline('*hola mundo*')).toBe('b(hola mundo)');
    expect(inline('texto *negrita* y _cursiva_ y ~tachado~ fin')).toBe('texto b(negrita) y i(cursiva) y s(tachado) fin');
  });

  it('se puede combinar', () => {
    expect(inline('*_hola_*')).toBe('b(i(hola))');
    expect(inline('_*hola*_')).toBe('i(b(hola))');
    expect(inline('~*hola*~')).toBe('s(b(hola))');
    expect(inline('*uno _dos_ tres*')).toBe('b(uno i(dos) tres)');
  });

  it('exige texto pegado a los símbolos', () => {
    expect(inline('* hola*')).toBe('* hola*');
    expect(inline('*hola *')).toBe('*hola *');
    expect(inline('* hola *')).toBe('* hola *');
    expect(inline('**')).toBe('**');
    expect(inline('****')).toBe('****');
  });

  it('deja tal cual lo que no se cierra', () => {
    expect(inline('*hola')).toBe('*hola');
    expect(inline('hola*')).toBe('hola*');
    expect(inline('_hola')).toBe('_hola');
    expect(inline('~5 min y ~10 min')).toBe('~5 min y ~10 min');
  });

  it('no formatea dentro de palabras ni cuentas', () => {
    expect(inline('snake_case_name')).toBe('snake_case_name');
    expect(inline('mi_archivo_final.txt')).toBe('mi_archivo_final.txt');
    expect(inline('5*3*2')).toBe('5*3*2');
    expect(inline('a * b * c')).toBe('a * b * c');
    expect(inline('foo*bar*')).toBe('foo*bar*');
    expect(inline('*hola*mundo')).toBe('*hola*mundo');
    expect(inline('_hola_mundo')).toBe('_hola_mundo');
  });

  it('acepta puntuación alrededor', () => {
    expect(inline('(*hola*)')).toBe('(b(hola))');
    expect(inline('¿*Qué* hacés?')).toBe('¿b(Qué) hacés?');
    expect(inline('*hola*, chau')).toBe('b(hola), chau');
    expect(inline('dijo "_no_".')).toBe('dijo "i(no)".');
    expect(inline('😀*hola*')).toBe('😀b(hola)');
    expect(inline('*ñandú*')).toBe('b(ñandú)');
  });

  it('con doble asterisco queda el de afuera suelto', () => {
    expect(inline('**hola**')).toBe('*b(hola)*');
  });

  it('el formato no cruza saltos de línea', () => {
    expect(inline('*uno\ndos*')).toBe('*uno\ndos*');
    expect(inline('*uno*\n*dos*')).toBe('b(uno)\nb(dos)');
  });

  it('respeta los links', () => {
    expect(inline('mirá https://x.com/a_b_c ahora')).toBe('mirá <https://x.com/a_b_c> ahora');
    expect(inline('_ver https://x.com/a_b_')).toBe('i(ver <https://x.com/a_b>)');
    expect(inline('*https://x.com*')).toBe('b(<https://x.com>)');
    expect(inline('entrá a https://x.com/a.')).toBe('entrá a <https://x.com/a>.');
    expect(inline('https://x.com/*a*/b')).toBe('<https://x.com/*a*/b>');
    expect(inline('http://')).toBe('http://');
  });

  it('código en línea no se interpreta', () => {
    expect(inline('usá `npm i` ya')).toBe('usá {npm i} ya');
    expect(inline('`*no*`')).toBe('{*no*}');
    expect(inline('```mono```')).toBe('{mono}');
    expect(inline('*a `b*c` d*')).toBe('b(a {b*c} d)');
    expect(inline('don`t')).toBe('don`t');
    expect(inline('``')).toBe('``');
    expect(inline('`` x')).toBe('`` x');
    expect(inline('` x`')).toBe('` x`');
    expect(inline('```sin cerrar')).toBe('```sin cerrar');
  });

  it('texto vacío o sin marcas', () => {
    expect(parseInline('')).toEqual([]);
    expect(parseInline('hola mundo')).toEqual([{ t: 'text', v: 'hola mundo' }]);
  });
});

describe('bloques', () => {
  it('listas con viñetas', () => {
    expect(blocks('- uno\n- dos')).toEqual(['bullet:uno', 'bullet:dos']);
    expect(blocks('* uno\n• dos')).toEqual(['bullet:uno', 'bullet:dos']);
    expect(blocks('- *uno*')).toEqual(['bullet:b(uno)']);
  });

  it('un asterisco pegado es negrita, no viñeta', () => {
    expect(blocks('*uno* dos')).toEqual(['line:b(uno) dos']);
    expect(blocks('-uno')).toEqual(['line:-uno']);
    expect(blocks('---')).toEqual(['line:---']);
  });

  it('listas numeradas conservan el número escrito', () => {
    expect(blocks('1. uno\n2) dos\n10. tres')).toEqual(['number1:uno', 'number2:dos', 'number10:tres']);
    expect(blocks('2026. año')).toEqual(['line:2026. año']);
    expect(blocks('1.5 litros')).toEqual(['line:1.5 litros']);
  });

  it('citas', () => {
    expect(blocks('> hola\n>chau')).toEqual(['quote:hola', 'quote:chau']);
    expect(blocks('> *hola*')).toEqual(['quote:b(hola)']);
  });

  it('mezcla texto, listas y citas', () => {
    expect(blocks('Compras:\n- leche\n- pan\n\nfin')).toEqual(['line:Compras:', 'bullet:leche', 'bullet:pan', 'line:', 'line:fin']);
  });

  it('descarta las líneas vacías del final pero no las del medio', () => {
    expect(blocks('hola\n\n')).toEqual(['line:hola']);
    expect(blocks('hola\n\nchau')).toEqual(['line:hola', 'line:', 'line:chau']);
    expect(blocks('\nhola')).toEqual(['line:', 'line:hola']);
    expect(blocks('')).toEqual([]);
  });

  it('bloques monoespaciados de varias líneas', () => {
    expect(blocks('```\ncodigo\nmás\n```')).toEqual(['pre:codigo\nmás']);
    expect(blocks('antes\n```\na\nb\n```\ndespués')).toEqual(['line:antes', 'pre:a\nb', 'line:después']);
    expect(blocks('```a\nb```')).toEqual(['pre:a\nb']);
    expect(blocks('uno ```a\nb``` dos')).toEqual(['line:uno ', 'pre:a\nb', 'line: dos']);
    expect(blocks('```\nuno\n```\n```\ndos\n```')).toEqual(['pre:uno', 'pre:dos']);
  });

  it('el monoespaciado de una sola línea sigue en línea', () => {
    expect(blocks('```x```')).toEqual(['line:{x}']);
    expect(blocks('a ```x``` b ```y\nz``` c')).toEqual(['line:a {x} b ', 'pre:y\nz', 'line: c']);
  });

  it('un bloque sin cerrar queda como texto', () => {
    expect(blocks('```\nsin cerrar')).toEqual(['line:```', 'line:sin cerrar']);
    expect(blocks('```\n```')).toEqual(['line:```', 'line:```']);
  });

  it('normaliza los saltos de línea de Windows', () => {
    expect(blocks('- a\r\n- b')).toEqual(['bullet:a', 'bullet:b']);
  });
});

describe('texto plano', () => {
  it('quita los símbolos y deja el texto', () => {
    expect(stripMarks('*Comprar* yerba')).toBe('Comprar yerba');
    expect(stripMarks('_turno_ con *Julieta* ~mañana~')).toBe('turno con Julieta mañana');
    expect(stripMarks('`npm i`')).toBe('npm i');
    expect(stripMarks('```x```')).toBe('x');
    expect(stripMarks('```\nuno\ndos\n```')).toBe('uno\ndos');
    expect(stripMarks('- *uno*\n2. _dos_\n> ~tres~')).toBe('- uno\n2. dos\n> tres');
  });

  it('no toca lo que no tiene formato', () => {
    for (const text of ['hola', 'hola\nmundo\n', '- a\n- b', '1. a', '> a', 'a_b_c', '5*3*2', 'https://x.com/a_b_c', 'a\r\nb', '* a', '  - x', '~5 min']) {
      expect(stripMarks(text)).toBe(text);
    }
  });

  it('plainLine da una línea sin símbolos', () => {
    expect(plainLine('*Turno* _traumatólogo_ 15:30')).toBe('Turno traumatólogo 15:30');
    expect(plainLine('sin nada')).toBe('sin nada');
  });
});

const sel = (text: string): [string, number, number] => {
  const a = text.indexOf('[');
  const b = text.indexOf(']');
  return [text.slice(0, a) + text.slice(a + 1, b) + text.slice(b + 1), a, b - 1];
};

const view = (e: Edit): string => (e.start === e.end ? `${e.value.slice(0, e.start)}|${e.value.slice(e.start)}` : `${e.value.slice(0, e.start)}[${e.value.slice(e.start, e.end)}]${e.value.slice(e.end)}`);

const wrap = (marked: string, mark: Parameters<typeof toggleWrap>[3]) => {
  const [value, a, b] = marked.includes('[') ? sel(marked) : [marked.replace('|', ''), marked.indexOf('|'), marked.indexOf('|')];
  return view(toggleWrap(value, a, b, mark));
};

describe('atajos: negrita, cursiva y compañía', () => {
  it('envuelve la selección', () => {
    expect(wrap('hola [mundo] feliz', '*')).toBe('hola *[mundo]* feliz');
    expect(wrap('hola [mundo] feliz', '_')).toBe('hola _[mundo]_ feliz');
    expect(wrap('hola [mundo] feliz', '~')).toBe('hola ~[mundo]~ feliz');
    expect(wrap('hola [mundo] feliz', '```')).toBe('hola ```[mundo]``` feliz');
    expect(wrap('hola [mundo] feliz', '`')).toBe('hola `[mundo]` feliz');
  });

  it('deja los espacios de los bordes afuera', () => {
    expect(wrap('hola[ mundo ]feliz', '*')).toBe('hola *[mundo]* feliz');
  });

  it('desenvuelve si ya estaba', () => {
    expect(wrap('hola [*mundo*] feliz', '*')).toBe('hola [mundo] feliz');
    expect(wrap('hola *[mundo]* feliz', '*')).toBe('hola [mundo] feliz');
    expect(wrap('hola ```[mundo]``` feliz', '```')).toBe('hola [mundo] feliz');
  });

  it('combina símbolos distintos', () => {
    expect(wrap('*[hola]*', '_')).toBe('*_[hola]_*');
    expect(wrap('[*hola*]', '_')).toBe('_[*hola*]_');
  });

  it('sin selección toma la palabra del cursor', () => {
    expect(wrap('hola mu|ndo feliz', '*')).toBe('hola *[mundo]* feliz');
    expect(wrap('hola *mu|ndo* feliz', '*')).toBe('hola [mundo] feliz');
    expect(wrap('hola mundo|', '_')).toBe('hola _[mundo]_');
    expect(wrap('|hola', '*')).toBe('*[hola]*');
  });

  it('sin palabra inserta el par y deja el cursor en el medio', () => {
    expect(wrap('|', '*')).toBe('*|*');
    expect(wrap('hola |', '_')).toBe('hola _|_');
    expect(wrap('hola | chau', '~')).toBe('hola ~|~ chau');
    expect(wrap('hola |', '```')).toBe('hola ```|```');
  });

  it('una selección de solo espacios inserta el par', () => {
    expect(wrap('a[  ]b', '*')).toBe('a*|*  b');
  });

  it('varias líneas: cada una por separado', () => {
    expect(wrap('[uno\ndos\n\ntres]', '*')).toBe('*[uno*\n*dos*\n\n*tres]*');
    expect(wrap('[*uno*\n*dos*]', '*')).toBe('[uno\ndos]');
    expect(wrap('[*uno*\ndos]', '*')).toBe('[*uno*\n*dos]*');
    expect(wrap('[uno\ndos]', '```')).toBe('```[uno\ndos]```');
  });

  it('la selección puede venir al revés', () => {
    const e = toggleWrap('hola mundo', 10, 5, '*');
    expect(view(e)).toBe('hola *[mundo]*');
  });
});

const lines = (marked: string, kind: Parameters<typeof toggleLines>[3]) => {
  const [value, a, b] = marked.includes('[') ? sel(marked) : [marked.replace('|', ''), marked.indexOf('|'), marked.indexOf('|')];
  return view(toggleLines(value, a, b, kind));
};

describe('atajos: listas y citas', () => {
  it('viñeta en la línea del cursor', () => {
    expect(lines('ho|la', 'bullet')).toBe('- ho|la');
    expect(lines('uno\nho|la', 'bullet')).toBe('uno\n- ho|la');
    expect(lines('|', 'bullet')).toBe('- |');
  });

  it('quita la viñeta si ya estaba', () => {
    expect(lines('- ho|la', 'bullet')).toBe('ho|la');
    expect(lines('* [uno\n- dos]', 'bullet')).toBe('[uno\ndos]');
  });

  it('varias líneas, saltando las vacías', () => {
    expect(lines('[uno\n\ndos]', 'bullet')).toBe('[- uno\n\n- dos]');
    expect(lines('[uno\ndos\ntres]', 'number')).toBe('[1. uno\n2. dos\n3. tres]');
    expect(lines('[uno\ndos]', 'quote')).toBe('[> uno\n> dos]');
  });

  it('cambia de un tipo de lista a otro', () => {
    expect(lines('[- uno\n- dos]', 'number')).toBe('[1. uno\n2. dos]');
    expect(lines('[1. uno\n2. dos]', 'bullet')).toBe('[- uno\n- dos]');
    expect(lines('[> uno]', 'bullet')).toBe('[- uno]');
  });

  it('completa las que faltan antes de quitar', () => {
    expect(lines('[- uno\ndos]', 'bullet')).toBe('[- uno\n- dos]');
  });

  it('no incluye la línea siguiente si la selección termina al inicio', () => {
    const text = 'uno\ndos\ntres';
    expect(view(toggleLines(text, 0, 4, 'bullet'))).toBe('[- uno]\ndos\ntres');
  });
});

const key = (patch: Partial<KeyLike>): KeyLike => ({ key: '', code: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...patch });

describe('atajos: teclas', () => {
  it('Ctrl+B, Ctrl+I, Ctrl+E en Windows y Linux', () => {
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', ctrlKey: true }), false)).toEqual({ type: 'wrap', mark: '*' });
    expect(shortcutFor(key({ key: 'B', code: 'KeyB', ctrlKey: true }), false)).toEqual({ type: 'wrap', mark: '*' });
    expect(shortcutFor(key({ key: 'i', code: 'KeyI', ctrlKey: true }), false)).toEqual({ type: 'wrap', mark: '_' });
    expect(shortcutFor(key({ key: 'e', code: 'KeyE', ctrlKey: true }), false)).toEqual({ type: 'wrap', mark: '`' });
  });

  it('Ctrl+Shift+X y Ctrl+Shift+M', () => {
    expect(shortcutFor(key({ key: 'X', code: 'KeyX', ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'wrap', mark: '~' });
    expect(shortcutFor(key({ key: 'M', code: 'KeyM', ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'wrap', mark: '```' });
  });

  it('Ctrl+Shift+8, 7 y 9 para listas y cita', () => {
    expect(shortcutFor(key({ key: '*', code: 'Digit8', ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'lines', kind: 'bullet' });
    expect(shortcutFor(key({ key: '&', code: 'Digit7', ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'lines', kind: 'number' });
    expect(shortcutFor(key({ key: '(', code: 'Digit9', ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'lines', kind: 'quote' });
  });

  it('en Mac se usa Cmd y no Ctrl', () => {
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', metaKey: true }), true)).toEqual({ type: 'wrap', mark: '*' });
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', ctrlKey: true }), true)).toBeNull();
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', metaKey: true }), false)).toBeNull();
  });

  it('sirve con otros teclados y no pisa AltGr', () => {
    expect(shortcutFor(key({ key: 'и', code: 'KeyB', ctrlKey: true }), false)).toEqual({ type: 'wrap', mark: '*' });
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', ctrlKey: true, altKey: true }), false)).toBeNull();
  });

  it('ignora lo demás', () => {
    expect(shortcutFor(key({ key: 'b', code: 'KeyB' }), false)).toBeNull();
    expect(shortcutFor(key({ key: 'z', code: 'KeyZ', ctrlKey: true }), false)).toBeNull();
    expect(shortcutFor(key({ key: 'b', code: 'KeyB', ctrlKey: true, shiftKey: true }), false)).toBeNull();
    expect(shortcutFor(key({ key: 'Enter', code: 'Enter', ctrlKey: true }), false)).toBeNull();
  });
});

describe('textos largos y patológicos', () => {
  const hostile = [
    '*a '.repeat(7000),
    '_'.repeat(20000),
    '`a '.repeat(7000),
    '*a_b~c`'.repeat(3000),
    '*a _b ~c '.repeat(2000),
    'https://x.com/a_b_c '.repeat(1000),
    '```\ncódigo\n```\n'.repeat(2000),
    '- *uno* _dos_ ~tres~\n'.repeat(3000),
  ];

  it('se analizan rápido y sin romperse', () => {
    const t0 = performance.now();
    for (const text of hostile) {
      expect(() => parseBlocks(text)).not.toThrow();
      expect(typeof stripMarks(text)).toBe('string');
    }
    expect(performance.now() - t0).toBeLessThan(1500);
  });

  it('quitar los símbolos nunca inventa texto', () => {
    const within = (small: string, big: string) => {
      let at = 0;
      for (const ch of small) {
        at = big.indexOf(ch, at);
        if (at === -1) return false;
        at += 1;
      }
      return true;
    };
    for (const text of ['hola *mundo* _feliz_ ~día~', '- a\n1. b\n> c\n```\nx\n```', '**x** __y__ ~~z~~', 'a*b*c', '*', '_ _', '`', '😀 *hola* 😀']) {
      expect(within(stripMarks(text), text)).toBe(true);
    }
  });
});
