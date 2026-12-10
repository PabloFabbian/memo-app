export const ALBUM_LIMIT = 60;
export const ALBUM_NAME_MAX = 60;
export const ALBUM_DESCRIPTION_MAX = 400;
export const ALBUM_SONGS_MAX = 300;

export interface AlbumDto {
  id: number;
  name: string;
  description: string;
  imageAt: string | null;
  songIds: number[];
}

export function cleanAlbumName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name !== '' && name.length <= ALBUM_NAME_MAX ? name : null;
}

export function cleanAlbumDescription(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?/g, '\n').trim();
  return text.length <= ALBUM_DESCRIPTION_MAX ? text : null;
}

export const albumCover = (album: Pick<AlbumDto, 'id' | 'imageAt'>): string | null => (album.imageAt ? `/api/albums/${album.id}/image?v=${encodeURIComponent(album.imageAt)}` : null);

export const albumOfSong = (albums: readonly AlbumDto[], noteId: number): AlbumDto | null => albums.find((a) => a.songIds.includes(noteId)) ?? null;

export function albumTag(count: number): string {
  return count === 0 ? 'Sin canciones' : count === 1 ? '1 canción' : `${count} canciones`;
}
