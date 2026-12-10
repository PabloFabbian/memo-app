export const DEFAULT_CALENDAR_COLOR = '#039BE5';

export interface PaletteColor {
  id: string;
  name: string;
  hex: string;
}

export const PALETTE: PaletteColor[] = [
  { id: '11', name: 'Tomate', hex: '#D50000' },
  { id: '4', name: 'Flamenco', hex: '#E67C73' },
  { id: '6', name: 'Mandarina', hex: '#F4511E' },
  { id: '5', name: 'Banana', hex: '#F6BF26' },
  { id: '2', name: 'Salvia', hex: '#33B679' },
  { id: '10', name: 'Albahaca', hex: '#0B8043' },
  { id: '7', name: 'Pavo real', hex: '#039BE5' },
  { id: '9', name: 'Arándano', hex: '#3F51B5' },
  { id: '1', name: 'Lavanda', hex: '#7986CB' },
  { id: '3', name: 'Uva', hex: '#8E24AA' },
  { id: '8', name: 'Grafito', hex: '#616161' },
];

const BY_ID = new Map(PALETTE.map((c) => [c.id, c]));

export const isColorId = (value: unknown): value is string => typeof value === 'string' && BY_ID.has(value);

export function colorOf(colorId: string | null | undefined, fallback: string): string {
  return (colorId ? BY_ID.get(colorId)?.hex : undefined) ?? fallback;
}

export function idOfColor(hex: string, fallback: string): string | null {
  const wanted = hex.toLowerCase();
  if (wanted === fallback.toLowerCase()) return null;
  return PALETTE.find((c) => c.hex.toLowerCase() === wanted)?.id ?? null;
}
