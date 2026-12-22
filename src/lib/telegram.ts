import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Token và chat ID nằm ngoài repo: biến môi trường hoặc file trong ~/.config/achievements (chmod 600). Không bao giờ in ra log. */
export const CONFIG_DIR = join(homedir(), '.config/achievements');
export const TOKEN_FILE = join(CONFIG_DIR, 'telegram-token');
export const CHAT_FILE = join(CONFIG_DIR, 'telegram-chat-id');

const readSecret = (env: string, file: string) => (process.env[env] || (existsSync(file) ? readFileSync(file, 'utf8') : '')).trim();
export const loadToken = () => readSecret('TELEGRAM_BOT_TOKEN', TOKEN_FILE);
export const loadChatId = () => readSecret('TELEGRAM_CHAT_ID', CHAT_FILE);

const apiBase = () => (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, '');

/** Gọi Bot API. Lỗi chỉ mang mã/mô tả của Telegram, không bao giờ chứa URL (có token). */
export async function callApi<T = unknown>(token: string, method: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('không kết nối được tới Telegram');
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!res.ok || !data?.ok) throw new Error(`Telegram trả lỗi ${res.status}${data?.description ? `: ${data.description}` : ''}`);
  return data.result as T;
}

export const sendMessage = (token: string, chatId: string, html: string) =>
  callApi(token, 'sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true });

/** Gửi file kèm chú thích (HTML, tối đa 1024 ký tự). */
export async function sendDocument(token: string, chatId: string, filePath: string, filename: string, caption: string): Promise<void> {
  const form = new FormData();
  form.set('chat_id', chatId);
  form.set('caption', caption);
  form.set('parse_mode', 'HTML');
  form.set('document', new Blob([readFileSync(filePath)]), filename);
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/bot${token}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error('không kết nối được tới Telegram');
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!res.ok || !data?.ok) throw new Error(`Telegram trả lỗi ${res.status}${data?.description ? `: ${data.description}` : ''}`);
}
