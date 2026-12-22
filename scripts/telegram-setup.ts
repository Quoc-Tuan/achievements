/**
 * Kết nối Telegram một lần: tìm chat ID của bạn rồi lưu, và gửi một tin thử.
 *
 *   1) Tạo bot với @BotFather, lưu token:  read -rs T && printf '%s' "$T" > ~/.config/achievements/telegram-token && chmod 600 ~/.config/achievements/telegram-token
 *   2) Mở bot và gửi cho nó một tin bất kỳ (ví dụ "hi")
 *   3) npm run telegram:setup
 *
 * Không in token. Chat ID lấy từ tin riêng (private) gần nhất gửi tới bot.
 */
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { callApi, CHAT_FILE, CONFIG_DIR, loadToken, sendMessage } from '../src/lib/telegram';

const token = loadToken();
if (!token) {
  console.error('Chưa có token. Lưu token vào ~/.config/achievements/telegram-token (xem hướng dẫn đầu file này).');
  process.exit(1);
}
try {
  const updates = await callApi<{ message?: { chat: { id: number; type: string; first_name?: string } } }[]>(token, 'getUpdates', { limit: 100 });
  const chat = [...updates].reverse().find((u) => u.message?.chat.type === 'private')?.message?.chat;
  if (!chat) {
    console.error('Chưa thấy tin nào gửi tới bot. Mở bot trong Telegram, gửi "hi" rồi chạy lại.');
    process.exit(1);
  }
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CHAT_FILE, String(chat.id), { mode: 0o600 });
  chmodSync(CHAT_FILE, 0o600);
  await sendMessage(token, String(chat.id), '✅ Đã kết nối. Bot sẽ nhắn riêng cho bạn khi có BKS bị vượt.');
  console.log(`Đã lưu chat ID cho ${chat.first_name ?? 'bạn'} và gửi tin thử. Kiểm tra Telegram.`);
} catch (e) {
  console.error(`Lỗi: ${e instanceof Error ? e.message : 'không rõ'}`);
  process.exit(1);
}
