import { headers } from 'next/headers';
import { Workspace } from '@/components/Workspace';
import { APP_NAME } from '@/lib/config';
import { kickSync } from '@/lib/gcal/kick';
import { unlockedSet } from '@/lib/http';
import { kickReminders } from '@/lib/remindersKick';
import { loadFolderView, loadState } from '@/lib/state';
import type { StateDto } from '@/lib/types';
import { parseView } from '@/lib/view';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const initialView = parseView((key) => one(sp[key]));

  const h = await headers();
  const mobile = h.get('sec-ch-ua-mobile') === '?1' || /Mobi|iPhone|iPod/i.test(h.get('user-agent') ?? '');

  kickSync({ due: true });
  kickReminders();

  let initial: StateDto | null = null;
  try {
    if (initialView.home) initial = await loadState({ unlocked: await unlockedSet(), notes: false, folders: true });
    else if (initialView.folderId !== null && !initialView.q) initial = await loadFolderView(await unlockedSet(), initialView.folderId, initialView.filter);
  } catch (e) {
    console.error(e);
  }

  return (
    <Workspace
      appName={APP_NAME}
      initialView={initialView}
      initial={initial}
      initialNow={new Date().toISOString()}
      initialDesktop={!mobile}
      authEnabled={Boolean(process.env.APP_PASSWORD)}
    />
  );
}
