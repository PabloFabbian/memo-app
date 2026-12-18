'use client';

import { useCallback, useEffect, useState } from 'react';
import { EditorController } from './controller';
import { STUDIO_THEME } from './pwa';
import { StudioSession } from './session';
import { Editor } from './screens/Editor';
import { Library } from './screens/Library';
import { useMemoLibrary, type LibraryState } from './useMemoLibrary';
import { Wordmark } from './ui/Wordmark';

type Route = { view: 'library' } | { view: 'editor'; id: string };

const MIN_WIDTH = 760;

function readRoute(): Route {
  const id = new URLSearchParams(window.location.search).get('p');
  return id ? { view: 'editor', id } : { view: 'library' };
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="studio">
      <header className="st-head">
        <Wordmark />
      </header>
      <main className="st-page">
        <section>
          <div className="st-hero">
            <h1>{title}</h1>
            <p>{text}</p>
          </div>
          <div className="st-actions">
            <a className="st-cta" href="/">
              Volver a Memo
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}

function EditorHost({ session, id, library, onBack }: { session: StudioSession; id: string; library: LibraryState; onBack: () => void }) {
  const [controller, setController] = useState<EditorController | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    let opened: EditorController | null = null;
    EditorController.open(session, id).then(
      (next) => {
        if (!alive) {
          void next?.dispose();
          return;
        }
        opened = next;
        if (next) setController(next);
        else setMissing(true);
      },
      () => alive && setMissing(true),
    );
    return () => {
      alive = false;
      setController(null);
      void opened?.dispose();
      session.closeMic();
    };
  }, [session, id]);

  if (missing) return <Notice title="No encontramos esa maqueta" text="Puede que la hayas borrado, o que se haya guardado en otro navegador." />;
  if (!controller) return <div className="studio" aria-busy="true" />;
  return <Editor controller={controller} session={session} library={library} onBack={onBack} />;
}

export function StudioApp() {
  const [session, setSession] = useState<StudioSession | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [roomy, setRoomy] = useState<boolean | null>(null);
  const library = useMemoLibrary();

  useEffect(() => {
    const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = color?.content ?? null;
    if (color) color.content = STUDIO_THEME;
    return () => {
      if (color && before !== null) color.content = before;
    };
  }, []);

  useEffect(() => {
    const next = new StudioSession();
    setSession(next);
    setRoute(readRoute());
    setRoomy(window.innerWidth >= MIN_WIDTH);
    const onPop = () => setRoute(readRoute());
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      next.release();
    };
  }, []);

  const go = useCallback((next: Route) => {
    window.history.pushState(null, '', next.view === 'editor' ? `/studio?p=${encodeURIComponent(next.id)}` : '/studio');
    setRoute(next);
  }, []);

  if (!session || !route || roomy === null) return <div className="studio" aria-busy="true" />;
  if (!roomy) return <Notice title="Studio necesita una pantalla más grande" text="Para grabar y editar las pistas hace falta lugar. Abrilo en la compu, o ensanchá la ventana y recargá la página." />;
  if (!session.supported()) return <Notice title="Este navegador no puede grabar" text="Studio necesita un navegador reciente con micrófono y audio avanzado, como Chrome o Edge en una computadora." />;
  if (route.view === 'editor') return <EditorHost key={route.id} session={session} id={route.id} library={library} onBack={() => go({ view: 'library' })} />;
  return <Library musicId={library.library.musicId} onOpen={(id) => go({ view: 'editor', id })} />;
}
