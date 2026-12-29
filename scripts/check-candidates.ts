/**
 * Quét thư mục lời giải ứng viên (.sol), báo Telegram khi có bản tốt hơn BKS hiện tại để bạn nộp lên CVRPLIB.
 *
 *   tsx scripts/check-candidates.ts [--dry]
 *
 * Thư mục: xem bên dưới (đường dẫn thật không đưa vào repo). Tên file phải chứa tên instance, ví dụ "XTW-n1001_v3.sol".
 * Trạng thái: ~/.local/state/achievements/candidates.json. So với dữ liệu trong data/cvrplib (timer 10 phút cập nhật).
 * Không tự nộp: form của CVRPLIB có reCAPTCHA, bước nộp do bạn làm.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identity, makeIsMine } from '../src/config/identity';
import {
  candidateMessage, confirmedMessage, currentBks, emptyState, invalidMessage, parseDirs, remindMessage, resolvePending, shouldNotify, supersededMessage,
  type Entry, type State,
} from '../src/lib/candidates';
import { loadStore } from '../src/lib/cvrplib/store';
import { compareValues } from '../src/lib/cvrplib/parse';
import type { BoundValue } from '../src/lib/cvrplib/types';
import { expectedCustomers, matchInstance, parseSol, solValue, validateSol } from '../src/lib/sol';
import { loadChatId, loadToken, sendDocument, sendMessage } from '../src/lib/telegram';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dry = process.argv.includes('--dry');
// Thư mục: $CANDIDATES_DIR (nhiều thư mục cách nhau bằng ':'), hoặc file ~/.config/achievements/candidates-dir (ngoài repo, mỗi dòng 1 thư mục), hoặc ~/bks-candidates.
const dirFile = join(homedir(), '.config/achievements/candidates-dir');
const configured = parseDirs(
  process.env.CANDIDATES_DIR || (existsSync(dirFile) ? readFileSync(dirFile, 'utf8') : ''),
  process.env.CANDIDATES_DIR ? ':' : '\n',
  homedir(),
);
const fallback = join(homedir(), 'bks-candidates');
const dirs = configured.length ? configured : [fallback];
const stateFile = process.env.CANDIDATES_STATE || join(homedir(), '.local/state/achievements/candidates.json');
const settleMs = Number(process.env.CANDIDATE_SETTLE_SECONDS ?? 60) * 1000;
const remindMin = Number(process.env.CANDIDATE_REMIND_MINUTES ?? 60);
const log = (m: string) => console.log(`${new Date().toISOString()}  ${m}`);

if (!configured.length) mkdirSync(fallback, { recursive: true });
const token = loadToken();
const chat = loadChatId();
if (!dry && (!token || !chat)) {
  log('Telegram chưa cấu hình (npm run telegram:setup), bỏ qua.');
  process.exit(0);
}

let store: ReturnType<typeof loadStore>;
try {
  store = loadStore(join(root, 'data/cvrplib'));
} catch {
  log('đang ghi dữ liệu dở, thử lại lượt sau');
  process.exit(0);
}
if (!store.instances) {
  log('chưa có data/cvrplib/instances.json');
  process.exit(0);
}
const info = new Map<string, { problem: string; set: string; boundsId: number; valueLength: number }>();
for (const p of store.instances.problems) {
  for (const s of p.sets) {
    // Tiêu chuẩn của bộ: số chỉ số trong giá trị BKS (XTW: [route, cost] = 2; X, Homberger: [cost] = 1), lấy từ instance nào của bộ đã có dữ liệu.
    const sample = s.instances.map((i) => store.history.get(i.boundsId)?.rows[0]?.value.length).find((n) => n !== undefined);
    for (const i of s.instances) info.set(i.name, { problem: p.id, set: s.id, boundsId: i.boundsId, valueLength: sample ?? (p.id === 'vrptw' ? 2 : 1) });
  }
}
const names = [...info.keys()];
const isMine = makeIsMine(identity);

const state: State = existsSync(stateFile) ? { ...emptyState(), ...JSON.parse(readFileSync(stateFile, 'utf8')) } : emptyState();
const save = () => {
  if (dry) return;
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
};
const say = async (html: string) => (dry ? console.log('[dry] ' + html + '\n') : sendMessage(token, chat, html));

const now = new Date();
const bksOf = (instance: string) => {
  const h = store.history.get(info.get(instance)!.boundsId);
  return h ? currentBks(h.rows) : null;
};

// 1) Ứng viên đang chờ nộp: xác nhận / đã bị vượt / nhắc.
for (const [instance, e] of Object.entries(state.entries)) {
  if (e.status !== 'pending' || !info.has(instance)) continue;
  const best = bksOf(instance);
  const r = resolvePending(e, best, isMine, now, remindMin * 60_000);
  if (!r) continue;
  try {
    if (r === 'confirmed') await say(confirmedMessage(instance, best!.value));
    else if (r === 'superseded') await say(supersededMessage(instance, e.value, best!));
    else await say(remindMessage(instance, e.value, remindMin));
    if (r === 'remind') e.reminded = true;
    else e.status = r;
    save();
  } catch (err) {
    log(`gửi lỗi: ${err instanceof Error ? err.message : 'không rõ'}`);
  }
}

// 2) File mới.
const best = new Map<string, { value: BoundValue; file: string; path: string }>();
const files = dirs.flatMap((dir, i) => {
  try {
    return readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.sol')).sort().map((f) => ({ f, path: join(dir, f) }));
  } catch {
    log(`không đọc được thư mục thứ ${i + 1}, bỏ qua`); // không ghi đường dẫn ra log
    return [];
  }
});
for (const { f, path } of files) {
  const st = statSync(path);
  if (now.getTime() - st.mtimeMs < settleMs) continue; // chờ file ghi xong
  const instance = matchInstance(f, names);
  if (!instance) continue;
  const sol = parseSol(readFileSync(path, 'utf8'));
  const errs = validateSol(sol, expectedCustomers(instance));
  if (errs.length) {
    const key = `${f}|${st.mtimeMs}`;
    if (!state.invalid[key]) {
      try {
        await say(invalidMessage(f, errs));
        state.invalid[key] = true;
        save();
      } catch (err) {
        log(`gửi lỗi: ${err instanceof Error ? err.message : 'không rõ'}`);
      }
    }
    continue;
  }
  const value = solValue(sol, info.get(instance)!.valueLength);
  const cur = best.get(instance);
  if (!cur || compareValues(value, cur.value) < 0) best.set(instance, { value, file: f, path });
}

for (const [instance, c] of best) {
  const bks = bksOf(instance);
  if (!shouldNotify(c.value, bks?.value ?? null, state.entries[instance])) continue;
  const meta = info.get(instance)!;
  const caption = candidateMessage({ instance, problem: meta.problem, set: meta.set, value: c.value, bks, bksMine: !!bks && isMine(bks), file: c.file });
  try {
    if (dry) console.log('[dry] ' + caption + `\n[dry] file: ${c.file} (${createHash('sha1').update(readFileSync(c.path)).digest('hex').slice(0, 8)})\n`);
    else await sendDocument(token, chat, c.path, c.file, caption);
    state.entries[instance] = { value: c.value, file: c.file, sentAt: now.toISOString(), status: 'pending', reminded: false } satisfies Entry;
    save();
    log(`${dry ? '(dry) sẽ báo' : 'đã báo'} ${instance}`);
  } catch (err) {
    log(`gửi lỗi: ${err instanceof Error ? err.message : 'không rõ'}`);
  }
}
log('xong');
