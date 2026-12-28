/**
 * Crawl CVRPLIB: danh sách instance -> data/cvrplib/instances.json,
 * lịch sử bound từng instance -> data/cvrplib/history/{boundsId}.json.
 *
 *   npm run crawl                 # tăng dần
 *   npm run crawl -- --full       # tải lại tất cả
 *   npm run crawl -- --limit 3    # thử với 3 instance cần tải đầu tiên
 *   npm run crawl -- --max-age 30 # số ngày coi cache là cũ
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBoundsHistory, parseInstanceList } from '../src/lib/cvrplib/parse';
import { needsRefresh, sameIgnoringFetchedAt } from '../src/lib/cvrplib/refresh';
import { loadSetSelection, selectSets } from '../src/lib/cvrplib/select';
import crawlParams from '../src/config/crawl.params.json';
import type { HistoryFile, InstancesFile, ProblemData } from '../src/lib/cvrplib/types';

const BASE = 'https://galgos.inf.puc-rio.br/cvrplib/en';
const LISTS = [
  { id: 'cvrp', url: `${BASE}/cvrp/instances` },
  { id: 'vrptw', url: `${BASE}/vrptw/instances` },
] as const;
// Không đưa email vào đây: repo có thể public. Đặt CRAWLER_CONTACT (URL repo) qua biến môi trường nếu muốn.
const UA = `achievements-crawler (personal BKS tracker${process.env.CRAWLER_CONTACT ? `; ${process.env.CRAWLER_CONTACT}` : ''})`;
const MIN_GAP_MS = 2000;
const TIMEOUT_MS = 20_000;
const RETRIES = 2;
const MAX_FAIL_RATIO = 0.1;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'data/cvrplib');
const historyDir = join(dataDir, 'history');

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? Number(args[i + 1]) : undefined;
};
const full = flag('full');
const limit = opt('limit');
const maxAgeDays = opt('max-age') ?? 30;

let lastRequestAt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url: string): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now() + (attempt > 0 ? 3000 * 2 ** (attempt - 1) : 0);
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`${url}: ${(lastErr as Error)?.message ?? lastErr}`);
}

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

/** Ghi file nếu nội dung đổi (bỏ qua fetchedAt). Trả về true nếu có ghi. */
function writeIfChanged(path: string, data: unknown): boolean {
  const old = readJson<unknown>(path);
  if (old && sameIgnoringFetchedAt(old, data)) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  return true;
}

async function main() {
  const now = new Date();
  const fetchedAt = now.toISOString();
  const warnings: string[] = [];

  // 1. Danh sách instance
  const selection = loadSetSelection(process.env, crawlParams);
  console.log('Bộ được crawl:', JSON.stringify(selection));
  const problems: ProblemData[] = [];
  for (const l of LISTS) {
    console.log(`Danh sách ${l.id}…`);
    const parsed = parseInstanceList(await fetchText(l.url));
    const { sets, missing } = selectSets(parsed.sets, selection[l.id]);
    if (missing.length) {
      const msg = `${l.id}: không thấy bộ ${missing.join(', ')} trên trang danh sách (sai tên? CVRPLIB đổi tên?)`;
      warnings.push(msg);
      console.warn('⚠', msg);
    }
    const empty = sets.filter((s) => s.instances.length === 0).map((s) => s.id);
    // Bộ đã chọn mà rỗng = parser hỏng; dừng để không ghi đè dữ liệu đang có.
    if (empty.length) throw new Error(`${l.id}: bộ ${empty.join(', ')} không có instance nào`);
    problems.push({ id: l.id, sets });
  }
  const instancesFile: InstancesFile = { fetchedAt, problems };
  const instancesChanged = writeIfChanged(join(dataDir, 'instances.json'), instancesFile);
  console.log(`instances.json: ${instancesChanged ? 'đã cập nhật' : 'không đổi'}`);

  // 2. Lịch sử bound
  const all = problems.flatMap((p) => p.sets.flatMap((s) => s.instances));
  const todo = all
    .map((inst) => {
      const cache = readJson<HistoryFile>(join(historyDir, `${inst.boundsId}.json`));
      return { inst, why: needsRefresh(inst, cache, { full, maxAgeDays, now }) };
    })
    .filter((t) => t.why !== null)
    .slice(0, limit);
  console.log(`Cần tải ${todo.length}/${all.length} instance.`);

  let changed = 0;
  const failed: string[] = [];
  for (const [i, { inst, why }] of todo.entries()) {
    try {
      const html = await fetchText(`${BASE}/bounds/${inst.boundsId}`);
      const h = parseBoundsHistory(html, inst.boundsId, fetchedAt);
      if (h.instance !== inst.name) throw new Error(`tên lệch: trang ghi "${h.instance}"`);
      if (writeIfChanged(join(historyDir, `${inst.boundsId}.json`), h)) changed++;
      console.log(`[${i + 1}/${todo.length}] ${inst.name} (${why}) ok`);
    } catch (e) {
      failed.push(inst.name);
      warnings.push(`${inst.name}: ${(e as Error).message}`);
      console.warn(`[${i + 1}/${todo.length}] ${inst.name} LỖI, giữ cache cũ: ${(e as Error).message}`);
    }
  }

  console.log(`\nXong: ${changed} file history đổi, ${failed.length} lỗi.`);
  warnings.forEach((w) => console.warn('⚠', w));
  if (todo.length > 0 && failed.length / todo.length > MAX_FAIL_RATIO) {
    console.error(`Lỗi ${failed.length}/${todo.length} > ${MAX_FAIL_RATIO * 100}%: thất bại.`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
