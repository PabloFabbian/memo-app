'use client';

import { useSyncExternalStore } from 'react';
import type { EditorController, EditorSnapshot } from './controller';
import type { SessionSnapshot, StudioSession } from './session';

export function useEditor(controller: EditorController): EditorSnapshot {
  return useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
}

export function useSession(session: StudioSession): SessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
}
