const API = 'https://api.telegram.org';

export async function openVoice(fileId: string, range: string | null): Promise<Response | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const meta = await fetch(`${API}/bot${token}/getFile`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ file_id: fileId }),
  });
  const data = (await meta.json()) as { ok: boolean; result?: { file_path?: string } };
  const path = data.ok ? data.result?.file_path : undefined;
  if (!path) return null;
  return fetch(`${API}/file/bot${token}/${path}`, { headers: range ? { range } : {} });
}
