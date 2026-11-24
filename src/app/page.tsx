import { Workspace, type View } from '@/components/Workspace';
import { APP_NAME } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.f);
  const unfiled = raw === 'none';
  const f = Number(raw);
  const q = (one(sp.q) ?? '').slice(0, 100);
  const home = raw === undefined && one(sp.t) === undefined && q === '' && one(sp.v) !== 'todo';
  const initialView: View = {
    home,
    folderId: !unfiled && Number.isInteger(f) && f > 0 ? f : null,
    unfiled,
    filter: one(sp.t) === 'tasks' ? 'tasks' : null,
    q,
  };
  return <Workspace appName={APP_NAME} initialView={initialView} authEnabled={Boolean(process.env.APP_PASSWORD)} />;
}
