'use client';

import { useEffect, useState } from 'react';
import { Aside } from '../editor/Aside';
import { Bar } from '../editor/Bar';
import { Header } from '../editor/Header';
import { Songs } from '../editor/Songs';
import { Tracks } from '../editor/Tracks';
import type { EditorController } from '../controller';
import { isTyping, keyAction, type KeyAction } from '../keys';
import type { StudioSession } from '../session';
import { useEditor, useSession } from '../useStore';
import type { LibraryState } from '../useMemoLibrary';
import { Export } from './Export';
import { Setup } from './Setup';
import { Shortcuts } from './Shortcuts';

type Overlay = 'export' | 'help' | 'setup' | 'songs' | null;

interface Props {
  controller: EditorController;
  session: StudioSession;
  library: LibraryState;
  onBack: () => void;
}

export function Editor({ controller, session, library, onBack }: Props) {
  const snap = useEditor(controller);
  const live = useSession(session);
  const [overlay, setOverlay] = useState<Overlay>(() => (session.settings.ready ? null : 'setup'));
  const firstRun = !live.settings.ready;

  useEffect(() => {
    void session.autoOpen();
  }, [session]);

  useEffect(() => {
    const open = (next: Overlay) => {
      if (controller.snapshot().phase === 'playing') controller.stopPlayback();
      setOverlay(next);
    };
    const run = (action: KeyAction) => {
      switch (action.type) {
        case 'play':
          void controller.togglePlay();
          break;
        case 'record':
          void controller.toggleRecord();
          break;
        case 'start':
          controller.seek(0);
          break;
        case 'end':
          controller.toEnd();
          break;
        case 'seek':
          controller.move(action.seconds);
          break;
        case 'arm':
          controller.armIndex(action.index);
          break;
        case 'mute':
          controller.toggleMute();
          break;
        case 'solo':
          controller.toggleSolo();
          break;
        case 'track':
          controller.addTrack();
          break;
        case 'metronome':
          session.update({ metronome: !session.settings.metronome });
          break;
        case 'count':
          session.update({ countIn: !session.settings.countIn });
          break;
        case 'monitor':
          session.update({ monitor: !session.settings.monitor });
          break;
        case 'loop':
          controller.toggleLoop();
          break;
        case 'undo':
          controller.undo();
          break;
        case 'redo':
          controller.redo();
          break;
        case 'split':
          controller.split();
          break;
        case 'delete':
          controller.deleteSelected();
          break;
        case 'export':
          open('export');
          break;
        case 'help':
          open('help');
          break;
        case 'zoom':
          controller.zoom(action.factor);
          break;
      }
    };
    const onKey = (event: KeyboardEvent) => {
      controller.unlock();
      if (overlay || event.isComposing || isTyping(event.target)) return;
      const phase = controller.snapshot().phase;
      const action = keyAction({ key: event.key, ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey, alt: event.altKey }, phase === 'recording' || phase === 'saving');
      if (!action) return;
      event.preventDefault();
      if (!event.repeat || action.type === 'seek') run(action);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ' && !overlay && !isTyping(event.target)) event.preventDefault();
    };
    const onHide = () => void controller.flush();
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pagehide', onHide);
    };
  }, [controller, session, overlay]);

  const openExport = () => {
    if (controller.snapshot().phase === 'playing') controller.stopPlayback();
    setOverlay('export');
  };

  return (
    <div className="studio" onPointerDown={() => controller.unlock()}>
      <Header controller={controller} session={session} snap={snap} settings={live.settings} onExport={openExport} onBack={onBack} />
      <div className="st-body">
        <main className="st-main">
          <Tracks controller={controller} snap={snap} />
          <Bar controller={controller} session={session} snap={snap} live={live} onSetup={() => setOverlay('setup')} onHelp={() => setOverlay('help')} />
        </main>
        <Aside project={snap.project} library={library} onPick={() => setOverlay('songs')} />
      </div>
      {snap.notice && (
        <div className="st-toast" role="status">
          {snap.notice}
        </div>
      )}
      {overlay === 'export' && <Export controller={controller} library={library} onClose={() => setOverlay(null)} />}
      {overlay === 'help' && <Shortcuts onClose={() => setOverlay(null)} />}
      {overlay === 'setup' && <Setup session={session} live={live} first={firstRun} onDone={() => setOverlay(null)} />}
      {overlay === 'songs' && (
        <Songs
          library={library}
          current={snap.project.memoNoteId}
          onClose={() => setOverlay(null)}
          onPick={(song) => {
            controller.link(song ? { id: song.id, title: song.title } : null);
            setOverlay(null);
          }}
        />
      )}
    </div>
  );
}
