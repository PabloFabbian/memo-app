'use client';

import { useEffect, useState } from 'react';
import { listLocalProjects, maquetaFileName, packLocalProject, takesOf, type RescueProject } from '@/lib/client/studioRescue';

function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function StudioRescue() {
  const [projects, setProjects] = useState<RescueProject[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    listLocalProjects().then(setProjects, () => setFailed(true));
  }, []);

  const download = async (items: RescueProject[]) => {
    setBusy(true);
    setMessage(null);
    try {
      for (const project of items) {
        save(await packLocalProject(project), maquetaFileName(project));
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      setMessage(items.length === 1 ? 'Se descargó el respaldo.' : `Se descargaron ${items.length} respaldos.`);
    } catch {
      setMessage('No se pudo armar el respaldo. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex max-w-[640px] flex-col gap-5 px-5 py-10">
      <h1 className="m-0 text-[28px] leading-tight font-extrabold">Maquetas de Studio</h1>
      <p className="m-0 text-[16px] leading-relaxed text-muted">
        Las maquetas que grabaste cuando Studio vivía dentro de Memo quedaron guardadas en este navegador. Descargalas como respaldo y abrilas en el Studio nuevo con «Abrir un respaldo».
      </p>

      {failed && (
        <p role="alert" className="m-0 text-[15px] font-medium">
          Este navegador no dejó leer las maquetas guardadas.
        </p>
      )}

      {projects !== null && projects.length === 0 && (
        <p className="m-0 text-[16px] font-medium">No hay maquetas guardadas en esta dirección. Si las grabaste en otra (por ejemplo localhost), abrí Studio ahí y usá «Respaldar».</p>
      )}

      {projects !== null && projects.length > 0 && (
        <>
          <ul aria-label="Maquetas encontradas" className="m-0 flex list-none flex-col gap-2 p-0">
            {projects.map((project) => {
              const takes = takesOf(project);
              return (
                <li key={project.id} className="flex items-center gap-3 rounded-[12px] border border-line p-3">
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-[16px]">{project.name}</strong>
                    <span className="text-[14px] text-muted">
                      Maqueta {project.number} · {takes === 0 ? 'sin tomas' : `${takes} ${takes === 1 ? 'toma' : 'tomas'}`}
                    </span>
                  </div>
                  <button type="button" className="btn-line" disabled={busy} onClick={() => void download([project])}>
                    Descargar
                  </button>
                </li>
              );
            })}
          </ul>
          {projects.length > 1 && (
            <button type="button" className="btn-dark self-start" disabled={busy} onClick={() => void download(projects)}>
              Descargar todas
            </button>
          )}
        </>
      )}

      {message && (
        <p role="status" className="m-0 text-[15px] font-medium">
          {message}
        </p>
      )}
    </main>
  );
}
