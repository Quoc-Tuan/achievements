import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HistoryFile, InstancesFile } from './types';

/** Đọc thư mục data/cvrplib (hoặc bản snapshot của nó). */
export function loadStore(dir: string): { instances: InstancesFile | null; history: Map<number, HistoryFile> } {
  const ip = join(dir, 'instances.json');
  const instances = existsSync(ip) ? (JSON.parse(readFileSync(ip, 'utf8')) as InstancesFile) : null;
  const history = new Map<number, HistoryFile>();
  const hd = join(dir, 'history');
  if (existsSync(hd)) {
    for (const f of readdirSync(hd).filter((f) => f.endsWith('.json'))) {
      const h = JSON.parse(readFileSync(join(hd, f), 'utf8')) as HistoryFile;
      history.set(h.boundsId, h);
    }
  }
  return { instances, history };
}
