/**
 * So sánh trạng thái suy ra giữa 2 bản dữ liệu, xuất báo cáo markdown.
 *
 *   tsx scripts/report-changes.ts --before <dir snapshot> [--after data/cvrplib] [--out report.md] [--json report.json]
 *
 * Nếu có biến GITHUB_OUTPUT thì ghi: has_changes, has_lost, has_gained, anomaly (true/false), lost_count.
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identity, makeIsMine } from '../src/config/identity';
import { summarize } from '../src/lib/bks-status';
import { loadStore } from '../src/lib/cvrplib/store';
import { diffSummaries, formatReport } from '../src/lib/report';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const beforeDir = opt('before');
if (!beforeDir) {
  console.error('Thiếu --before <thư mục snapshot data/cvrplib trước khi crawl>');
  process.exit(2);
}
const afterDir = resolve(opt('after', join(root, 'data/cvrplib'))!);
const out = opt('out', 'report.md')!;
const jsonOut = opt('json');

const before = loadStore(resolve(beforeDir));
const after = loadStore(afterDir);
if (!after.instances) {
  console.error(`Không có instances.json trong ${afterDir}`);
  process.exit(1);
}
const isMine = makeIsMine(identity);
const opts = { countTies: identity.countTies };
// Cùng danh sách instance (bản sau) cho cả hai phía để so sánh công bằng.
const sb = summarize(after.instances, (id) => before.history.get(id) ?? null, isMine, opts);
const sa = summarize(after.instances, (id) => after.history.get(id) ?? null, isMine, opts);

const changes = diffSummaries(sb.problems, sa.problems);
const md = formatReport(changes, sb.total, sa.total, new Date().toISOString().slice(0, 10));
writeFileSync(out, md);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ before: sb.total, after: sa.total, changes }, null, 2) + '\n');

const lost = changes.filter((c) => c.kind === 'lost');
const flags = {
  has_changes: changes.length > 0,
  has_lost: lost.length > 0,
  has_gained: changes.some((c) => c.kind === 'gained'),
  anomaly: changes.some((c) => c.kind === 'contributions' && c.afterContributions < c.beforeContributions),
  lost_count: lost.length,
};
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(flags).map(([k, v]) => `${k}=${v}\n`).join(''));
console.log(md);
console.log('flags:', JSON.stringify(flags));
