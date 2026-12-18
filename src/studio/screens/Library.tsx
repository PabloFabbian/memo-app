'use client';

import { useEffect, useState } from 'react';
import { projectEnd } from '../engine/clips';
import { clockText } from '../engine/timeline';
import type { Project } from '../model';
import { newProject } from '../model';
import * as store from '../store';
import { IconBack } from '../ui/Icons';
import { Wordmark } from '../ui/Wordmark';

interface Props {
  musicId: number | null;
  onOpen: (id: string) => void;
}

function when(time: number): string {
  const date = new Date(time);
  const day = date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  const hour = date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${day}, ${hour}`;
}

function facts(project: Project): string {
  const takes = project.tracks.reduce((sum, t) => sum + t.clips.length, 0);
  const end = projectEnd(project.tracks);
  const parts: string[] = [];
  if (project.name !== `Maqueta ${project.number}`) parts.push(`Maqueta ${project.number}`);
  parts.push(`${project.bpm} BPM`, takes === 0 ? 'sin tomas' : `${takes} ${takes === 1 ? 'toma' : 'tomas'}`);
  if (end > 0) parts.push(clockText(end));
  if (project.memoTitle && project.memoTitle !== project.name) parts.push(`en Memo: ${project.memoTitle}`);
  return parts.join(' · ');
}

export function Library({ musicId, onOpen }: Props) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);

  const load = () => {
    store.listProjects().then(setProjects, () => setFailed(true));
  };

  useEffect(() => {
    store.listProjects().then(setProjects, () => setFailed(true));
    void store.keepStorage();
  }, []);

  const create = async () => {
    const number = (projects ?? []).reduce((top, p) => Math.max(top, p.number), 0) + 1;
    const project = newProject(number);
    try {
      await store.saveProject(project);
      onOpen(project.id);
    } catch {
      setFailed(true);
    }
  };

  const remove = async (id: string) => {
    setAsking(null);
    try {
      await store.deleteProject(id);
    } finally {
      load();
    }
  };

  return (
    <div className="studio">
      <header className="st-head">
        <a href={musicId === null ? '/' : `/?f=${musicId}`} className="st-back" aria-label="Volver a Música">
          <IconBack />
        </a>
        <Wordmark />
      </header>
      <main className="st-page">
        <section>
          <div className="st-hero">
            <h1>Tus maquetas</h1>
            <p>Grabá guitarra, voz y coros en pistas y mezclalas para armar una maqueta. Todo queda guardado en esta compu, y la mezcla final la mandás a Memo.</p>
          </div>

          {failed && (
            <p className="st-note warn" role="alert">
              Este navegador no deja guardar maquetas. Probá fuera de una ventana privada.
            </p>
          )}

          <div className="st-actions">
            <button type="button" className="st-cta acc big" onClick={() => void create()} disabled={failed || projects === null}>
              Nueva maqueta
            </button>
          </div>

          {projects !== null && projects.length === 0 && (
            <div className="st-empty-page">
              <p>Todavía no hay maquetas. Empezá una y Studio te prepara cinco pistas: guitarra, segunda guitarra, voz principal, coros y percusión.</p>
            </div>
          )}

          {projects !== null && projects.length > 0 && (
            <ul className="st-projects" aria-label="Maquetas">
              {projects.map((project) => (
                <li key={project.id} className="st-project">
                  <button type="button" className="open" onClick={() => onOpen(project.id)}>
                    <strong>{project.name}</strong>
                    <span>{facts(project)}</span>
                    <span>Editada {when(project.updatedAt)}</span>
                  </button>
                  {asking === project.id ? (
                    <>
                      <span>¿Borrar esta maqueta y sus tomas?</span>
                      <button type="button" className="st-ghost danger" onClick={() => void remove(project.id)}>
                        Sí, borrar
                      </button>
                      <button type="button" className="st-ghost" onClick={() => setAsking(null)}>
                        No
                      </button>
                    </>
                  ) : (
                    <button type="button" className="st-ghost" aria-label={`Borrar ${project.name}`} onClick={() => setAsking(project.id)}>
                      Borrar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
