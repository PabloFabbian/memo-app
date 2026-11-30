import { after } from 'next/server';
import { hasGoogleEnv } from './config';
import { sync, type SyncOptions } from './sync';

export function kickSync(options: SyncOptions = {}): void {
  if (!hasGoogleEnv()) return;
  const run = () => sync(options).then(() => undefined, (e: unknown) => console.error(e));
  try {
    after(run);
  } catch {
    void run();
  }
}
