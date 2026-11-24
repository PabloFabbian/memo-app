import { Workspace, type View } from '@/components/Workspace';
import { APP_NAME } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const f = Number(one(sp.f));
  const t = one(sp.t);
  const initialView: View = {
    folderId: Number.isInteger(f) && f > 0 ? f : null,
    filter: t === 'tasks' || t === 'events' ? t : null,
    q: (one(sp.q) ?? '').slice(0, 100),
  };
  return <Workspace appName={APP_NAME} initialView={initialView} authEnabled={Boolean(process.env.APP_PASSWORD)} />;
}
