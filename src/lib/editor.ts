import { extractUrls, stripUrls } from './text';

export type EditorKind = 'song' | 'link' | 'plain';

export interface EditorSubject {
  body: string;
  song?: unknown;
  link?: unknown;
}

export function editorKind(note: EditorSubject, folderKey: string | null): EditorKind {
  if (note.song || folderKey === 'musica') return 'song';
  if (extractUrls(note.body).length > 0 && (note.link || folderKey === 'links' || stripUrls(note.body) === '')) return 'link';
  return 'plain';
}
