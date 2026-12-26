import { StudioRescue } from '@/components/StudioRescue';
import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/config';

export const metadata: Metadata = { title: `Maquetas de Studio · ${APP_NAME}` };

export default function Page() {
  return <StudioRescue />;
}
