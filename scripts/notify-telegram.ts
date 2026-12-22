/**
 * Gửi tin Telegram khi có instance mình bị vượt BKS (kind = "lost" trong report.json).
 *
 *   tsx scripts/notify-telegram.ts --json report.json [--dry]
 *
 * Cấu hình (ngoài repo): ~/.config/achievements/telegram-token và telegram-chat-id, hoặc biến môi trường
 * TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID. Thiếu cấu hình => bỏ qua, thoát 0. Không in token.
 */
import { readFileSync } from 'node:fs';
import { formatAlert } from '../src/lib/bks-alert';
import { loadChatId, loadToken, sendMessage } from '../src/lib/telegram';

const args = process.argv.slice(2);
const i = args.indexOf('--json');
if (i < 0 || !args[i + 1]) {
  console.error('Thiếu --json <report.json>');
  process.exit(2);
}
const changes = JSON.parse(readFileSync(args[i + 1], 'utf8')).changes ?? [];
const msg = formatAlert(changes);
if (!msg) {
  console.log('Telegram: không có BKS nào bị vượt, không gửi.');
  process.exit(0);
}
if (args.includes('--dry')) {
  console.log('Telegram (dry run):\n' + msg);
  process.exit(0);
}
const token = loadToken();
const chat = loadChatId();
if (!token || !chat) {
  console.log('Telegram: chưa cấu hình (chạy "npm run telegram:setup"), bỏ qua.');
  process.exit(0);
}
try {
  await sendMessage(token, chat, msg);
  console.log('Telegram: đã gửi.');
} catch (e) {
  console.error(`Telegram: gửi lỗi: ${e instanceof Error ? e.message : 'không rõ'}`);
  process.exit(1);
}
