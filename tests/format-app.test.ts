import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Inline, Rich } from '@/components/Rich';
import { classify, detectTask } from '@/lib/classify';
import { parseEvent } from '@/lib/events';
import { eventTitle, signature, toInsert, toTextPatch } from '@/lib/gcal/map';
import { suggest } from '@/lib/suggest';
import { fromLocal, toLocal } from '@/lib/time';

const now = fromLocal(2026, 11, 24, 10, 0);

describe('el formato no cambia cómo se clasifica', () => {
  it('detecta tareas con símbolos pegados a la primera palabra', () => {
    expect(detectTask('*Comprar* yerba')).toBe(true);
    expect(detectTask('_comprar_ yerba')).toBe(true);
    expect(detectTask('~hacer~ algo')).toBe(true);
    expect(detectTask('- [ ] *llamar* a Juan')).toBe(true);
    expect(detectTask('*Hermosa* tarde')).toBe(false);
  });

  it('detecta fecha y hora aunque tengan formato', () => {
    const e = parseEvent('*Turno* con _Julieta_ mañana *15:30*', now)!;
    const p = toLocal(e.at);
    expect([p.d, p.hh, p.mm]).toEqual([25, 15, 30]);
    expect(e.hasTime).toBe(true);
  });

  it('manda a su carpeta con palabras clave en negrita o cursiva', () => {
    expect(classify('_Turno_ dentista mañana 10:00', now).folderKey).toBe('medico.odontologia');
    expect(classify('*Julieta* me dijo algo', now).folderKey).toBe('psicologa.temas');
    expect(classify('*Turno* con _Julieta_ mañana 15:30', now).eventAt).not.toBeNull();
  });

  it('guarda el cuerpo con los símbolos puestos', () => {
    expect(classify('*Comprar* _yerba_ #tarea', now).body).toBe('*Comprar* _yerba_');
  });

  it('un link en negrita sigue siendo un link', () => {
    expect(classify('*https://example.com/nota*', now).folderKey).toBe('links');
  });

  it('una frase en negrita sigue siendo frase', () => {
    expect(classify('*“No hay mal que por bien no venga”*', now).folderKey).toBe('frases');
  });

  it('sugiere carpeta sin que estorben los guiones bajos', () => {
    expect(suggest('_ansiedad_ y *miedo* otra vez')?.folderKey).toBe('psicologa.temas');
  });

  it('las notas sin formato dan lo mismo que antes', () => {
    expect(classify('Comprar pilas', now).isTask).toBe(true);
    expect(classify('mi_archivo_final.txt', now).folderKey).toBeNull();
  });
});

describe('Google Calendar con formato', () => {
  it('el título sale sin símbolos', () => {
    expect(eventTitle('*Turno* _traumatólogo_ mañana 15:30')).toBe('Turno traumatólogo');
    expect(eventTitle('~Reunión~ con `Juan` viernes 10:00')).toBe('Reunión con Juan');
  });

  it('la descripción conserva el texto completo con sus símbolos', () => {
    const n = { id: 1, body: '*Turno* mañana 15:30\nTraer _estudios_', at: now, hasTime: true };
    const body = toInsert(n, 'abc');
    expect(body.summary).toBe('Turno');
    expect(body.description).toBe('*Turno* mañana 15:30\nTraer _estudios_');
  });

  it('no repite el título en la descripción si la nota es solo eso', () => {
    const n = { id: 2, body: '*Dentista*', at: now, hasTime: true };
    expect(toInsert(n, 'abc').description).toBeUndefined();
    expect(toTextPatch(n)).toEqual({ summary: 'Dentista', description: '' });
  });

  it('cambiar solo el formato cambia la firma si cambia el texto enviado', () => {
    expect(signature('Dentista 3/12')).not.toBe(signature('*Dentista* 3/12'));
  });
});

const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

describe('cómo se dibuja', () => {
  it('una línea con formato', () => {
    expect(html(createElement(Rich, { text: 'a *b* _c_ ~d~ `e`' }))).toBe('<div class="rl">a <b>b</b> <i>c</i> <s>d</s> <code class="rcode">e</code></div>');
  });

  it('listas, citas y bloques', () => {
    expect(html(createElement(Rich, { text: '- uno\n1. dos\n> tres' }))).toBe('<div class="rb" data-m="•">uno</div><div class="rb n" data-m="1.">dos</div><blockquote class="rq">tres</blockquote>');
    expect(html(createElement(Rich, { text: '```\na < b\n```' }))).toBe('<pre class="rpre">a &lt; b</pre>');
  });

  it('las líneas vacías ocupan su lugar y la del final no', () => {
    expect(html(createElement(Rich, { text: 'a\n\nb\n' }))).toBe('<div class="rl">a</div><div class="rl"><br/></div><div class="rl">b</div>');
  });

  it('un link se muestra con su dominio y no se formatea por dentro', () => {
    const out = html(createElement(Rich, { text: 'mirá https://www.example.com/a_b_c ya' }));
    expect(out).toContain('href="https://www.example.com/a_b_c"');
    expect(out).toContain('example.com');
    expect(out).not.toContain('<i>');
  });

  it('el texto se escapa', () => {
    expect(html(createElement(Rich, { text: '<script>alert(1)</script> *x*' }))).toBe('<div class="rl">&lt;script&gt;alert(1)&lt;/script&gt; <b>x</b></div>');
  });

  it('resalta la búsqueda dentro del formato', () => {
    expect(html(createElement(Rich, { text: 'una *negrita* larga', query: 'negr' }))).toBe('<div class="rl">una <b><mark class="hl">negr</mark>ita</b> larga</div>');
  });

  it('en línea no agrega bloques', () => {
    expect(html(createElement(Inline, { text: '*Turno* con _Ana_' }))).toBe('<b>Turno</b> con <i>Ana</i>');
  });
});
