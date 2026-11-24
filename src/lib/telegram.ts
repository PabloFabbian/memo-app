const API = 'https://api.telegram.org';

function token(): string {
  const value = process.env.TELEGRAM_BOT_TOKEN;
  if (!value) throw new Error('TELEGRAM_BOT_TOKEN is not set');
  return value;
}

export async function call<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API}/bot${token()}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`telegram ${method}: ${data.description ?? res.status}`);
  return data.result;
}

export async function sendMessage(chatId: number, text: string): Promise<void> {
  await call('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true });
}

export async function openFile(fileId: string, range: string | null): Promise<Response | null> {
  const file = await call<{ file_path?: string }>('getFile', { file_id: fileId });
  if (!file.file_path) return null;
  return fetch(`${API}/file/bot${token()}/${file.file_path}`, { headers: range ? { range } : {} });
}
