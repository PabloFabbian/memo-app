import { describe, expect, it } from 'vitest';
import { maquetaFileName, packMaqueta, takesOf, type RescueProject } from '@/lib/client/studioRescue';

const project: RescueProject = {
  id: 'p1',
  name: 'Mi tema',
  number: 3,
  updatedAt: 1,
  tracks: [{ clips: [{ recordingId: 'r1' }, { recordingId: 'r1' }] }, { clips: [] }, {}],
};

describe('studio rescue', () => {
  it('writes the maqueta layout: magic, header length, header and 16-bit samples', () => {
    const pcm = Int16Array.from([0, 1000, -1000, 32767]);
    const bytes = packMaqueta(project, [{ id: 'r1', sampleRate: 48000, frames: 4, createdAt: 5, pcm }], 99);
    expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('STUDIOMQ');
    const length = new DataView(bytes.buffer).getUint32(8, true);
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + length)));
    expect(header.version).toBe(1);
    expect(header.exportedAt).toBe(99);
    expect(header.project.id).toBe('p1');
    expect(header.recordings).toEqual([{ id: 'r1', sampleRate: 48000, frames: 4, createdAt: 5 }]);
    const body = new DataView(bytes.buffer, 12 + length);
    expect([0, 1, 2, 3].map((i) => body.getInt16(i * 2, true))).toEqual([0, 1000, -1000, 32767]);
    expect(bytes.length).toBe(12 + length + 8);
  });

  it('counts takes and names files', () => {
    expect(takesOf(project)).toBe(2);
    expect(maquetaFileName(project)).toBe('Mi tema - Maqueta 3.maqueta');
    expect(maquetaFileName({ ...project, name: 'Sin título' })).toBe('Maqueta 3.maqueta');
    expect(maquetaFileName({ ...project, name: 'a/b:c' })).toBe('a-b-c - Maqueta 3.maqueta');
  });
});
