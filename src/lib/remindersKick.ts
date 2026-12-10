import { after } from 'next/server';
import { runDue } from './remindersRepo';
import { readVapid } from './webpush';

const EVERY_MS = 20 * 1000;
let last = 0;

export function kickReminders(): void {
  if (!readVapid()) return;
  const now = Date.now();
  if (now - last < EVERY_MS) return;
  last = now;
  const run = () => runDue().then(() => undefined, (e: unknown) => console.error(e));
  try {
    after(run);
  } catch {
    void run();
  }
}
