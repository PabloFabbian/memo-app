import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Workspace } from '@/components/Workspace';
import { APP_NAME } from '@/lib/config';
import { kickSync } from '@/lib/gcal/kick';
import { unlockedSet } from '@/lib/http';
import { kickReminders } from '@/lib/remindersKick';
import { loadFolderView, loadState } from '@/lib/state';
import type { StateDto } from '@/lib/types';
import { pageTitle, parseView, type View } from '@/lib/view';

export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

async function viewOf(searchParams: Search): Promise<View> {
  const sp = await searchParams;
  return parseView((key) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  });
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const view = await viewOf(searchParams);
  if (view.home || view.unfiled || view.q || view.folderId === null) return { title: pageTitle(APP_NAME, view, []) };
  try {
    const state = await loadState({ unlocked: await unlockedSet(), notes: false, folders: true });
    return { title: pageTitle(APP_NAME, view, state.folders ?? []) };
  } catch {
    return { title: APP_NAME };
  }
}

export default async function Page({ searchParams }: { searchParams: Search }) {
  const initialView = await viewOf(searchParams);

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
