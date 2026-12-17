/** Liệt kê mọi reportedBy duy nhất khớp identity để kiểm tra không khớp nhầm người khác. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identity, makeIsMine } from '../src/config/identity';
import type { HistoryFile } from '../src/lib/cvrplib/types';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../data/cvrplib/history');
if (!existsSync(dir)) {
  console.error('Chưa có data/cvrplib/history. Chạy crawl trước.');
  process.exit(1);
}
const isMine = makeIsMine(identity);
const found = new Map<string, { count: number; instances: Set<string> }>();
let files = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const h = JSON.parse(readFileSync(join(dir, f), 'utf8')) as HistoryFile;
  files++;
  for (const r of h.rows) {
    if (!isMine(r)) continue;
    const e = found.get(r.reportedBy) ?? { count: 0, instances: new Set<string>() };
    e.count++;
    e.instances.add(h.instance);
    found.set(r.reportedBy, e);
  }
}
console.log(`Quét ${files} file history. ${found.size} reportedBy khác nhau khớp:\n`);
for (const [text, e] of [...found].sort((a, b) => b[1].count - a[1].count)) {
  console.log(`• ${text.slice(0, 200)}\n    ${e.count} dòng, ${e.instances.size} instance (vd. ${[...e.instances].slice(0, 3).join(', ')})`);
}
if (found.size === 0) console.log('(không có dòng nào khớp)');
