import { join } from 'node:path';
import { identity, makeIsMine } from '../config/identity';
import { modules, type VrpConfig } from '../config/modules';
import { computeEvents, summarize, type IsMine, type InstanceStatus } from './bks-status';
import { loadStore } from './cvrplib/store';
import type { HistoryFile, InstancesFile } from './cvrplib/types';
import type { OverviewTotals, RecentEvent, Status, ValueKind, VrpInstance, VrpModuleData, VrpProblem, VrpSet } from './vrp-types';

const BOUNDS_URL = 'https://galgos.inf.puc-rio.br/cvrplib/en/bounds/';
const LABEL = { cvrp: 'CVRP', vrptw: 'VRPTW' } as const;
const KIND: Record<'cvrp' | 'vrptw', ValueKind> = { cvrp: 'single', vrptw: 'vehicles-distance' };
const DEFAULT_ORDER = ['X', 'XL', 'XTW'];

export function parseNameParams(name: string): { n: number | null; k: number | null } {
  const n = name.match(/-n(\d+)/)?.[1];
  const k = name.match(/-k(\d+)/)?.[1];
  return { n: n ? Number(n) : null, k: k ? Number(k) : null };
}

/** specs 3.2 4.5: cột = 10 nếu n >= 100, ngược lại ceil(sqrt(n)). */
export const gridCols = (n: number) => (n >= 100 ? 10 : Math.max(1, Math.ceil(Math.sqrt(n))));

/**
 * Wide-screen columns (>= 900px): every set uses about the same width as the 100-instance set (max 20 columns),
 * so the grid fills its box. Rows are balanced: 100 -> 20 x 5, 300 -> 20 x 15, 56 -> 19 x 3, 10 -> 10 x 1.
 */
export function gridColsWide(n: number): number {
  if (n <= 0) return 1;
  const rows = Math.ceil(n / 20);
  return Math.ceil(n / rows);
}

/** Chọn mặc định: held đầu tiên, rồi lost đầu tiên, rồi instance đầu tiên. */
export function defaultIndex(statuses: Status[]): number {
  const h = statuses.indexOf('held');
  if (h >= 0) return h;
  const l = statuses.indexOf('lost');
  return l >= 0 ? l : 0;
}

/** Bộ có kết quả trước (nhiều held trước), sau đó theo thứ tự cấu hình/mặc định. */
export function orderSets<T extends { id: string; held: number; ever: number; contributions: number }>(sets: T[], configured: string[] | 'auto'): T[] {
  const base = configured === 'auto' ? DEFAULT_ORDER : configured;
  const rank = (id: string) => {
    const i = base.indexOf(id);
    return i >= 0 ? i : base.length + 1;
  };
  const withResults = sets.filter((s) => s.ever > 0).sort((a, b) => b.held - a.held || b.contributions - a.contributions || rank(a.id) - rank(b.id));
  const rest = sets.filter((s) => s.ever === 0).sort((a, b) => rank(a.id) - rank(b.id));
  return [...withResults, ...rest];
}

/** An instance is proven optimal when any row of its bound history carries CVRPLIB's "Optimal" badge. */
function isOptimal(h: HistoryFile | null | undefined): boolean {
  return !!h?.rows.some((r) => (r.statuses ?? []).includes('Optimal'));
}

function toInstance(
  name: string, index: number, boundsId: number, st: InstanceStatus | null, optimal: boolean,
): VrpInstance {
  const { n, k } = parseNameParams(name);
  return {
    name, index, n, k,
    status: st?.state ?? 'none',
    optimal,
    hasHistory: st !== null,
    bks: st?.bks ? { value: st.bks.value, holder: st.bks.reportedBy, timestamp: st.bks.timestamp } : null,
    myBest: st?.bestMine ? { value: st.bestMine.value } : null,
    contributions: st?.contributions ?? 0,
    lastContribution: st?.lastContribution ? { timestamp: st.lastContribution.timestamp, boundId: st.lastContribution.boundId } : null,
    boundsUrl: `${BOUNDS_URL}${boundsId}`,
    post: null, // blog: chưa có nguồn dữ liệu
  };
}

export interface BuildInput {
  instances: InstancesFile | null;
  history: Map<number, HistoryFile>;
  isMine: IsMine;
  countTies: boolean;
  config: VrpConfig;
  /** Ghi đè thời điểm cập nhật (ISO), ví dụ lúc workflow crawl xong. */
  updatedAtOverride?: string;
}

export function buildVrp(input: BuildInput): { module: VrpModuleData; totals: OverviewTotals } {
  const { instances, history, isMine, countTies, config } = input;
  if (!instances) {
    return {
      module: { updatedAt: null, hasData: false, problems: [], recent: [] },
      totals: { heldCount: 0, totalContributions: 0, everCount: 0, setsWithResults: 0, problemsWithResults: '' },
    };
  }
  const summary = summarize(instances, (id) => history.get(id) ?? null, isMine, { countTies });

  const recent: RecentEvent[] = [];
  const problems: VrpProblem[] = [];
  let setsWithResults = 0;
  const problemsWithResults: string[] = [];

  for (const ps of summary.problems) {
    if (!config.problems.includes(ps.id)) continue;
    const wanted = config.sets[ps.id];
    const sets: VrpSet[] = [];
    let problemHasResults = false;
    for (const ss of ps.sets) {
      if (ss.items.length === 0) continue;
      if (ss.everCount > 0) {
        setsWithResults++;
        problemHasResults = true;
      }
      for (const it of ss.items) {
        const h = history.get(it.boundsId);
        if (!h) continue;
        for (const ev of computeEvents(h.rows, isMine)) {
          recent.push({ type: ev.type, instance: it.name, problem: ps.id, set: ss.id, value: ev.value, by: ev.type === 'lost' ? ev.by : undefined, timestamp: ev.timestamp });
        }
      }
      if (wanted !== 'auto' && !wanted.includes(ss.id)) continue;
      const insts = ss.items.map((it, i) => toInstance(it.name, i + 1, it.boundsId, it.status, isOptimal(history.get(it.boundsId))));
      sets.push({
        id: ss.id, total: insts.length, optimal: insts.filter((x) => x.optimal).length, held: ss.heldCount, ever: ss.everCount, contributions: ss.totalContributions,
        cols: gridCols(insts.length), colsWide: gridColsWide(insts.length), defaultIndex: defaultIndex(insts.map((x) => x.status)), instances: insts,
      });
    }
    if (problemHasResults) problemsWithResults.push(LABEL[ps.id]);
    problems.push({ id: ps.id, label: LABEL[ps.id], valueKind: KIND[ps.id], held: ps.heldCount, sets: orderSets(sets, wanted) });
  }

  recent.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));

  const stamps = [instances.fetchedAt, ...[...history.values()].map((h) => h.fetchedAt)].filter(Boolean).sort();
  const updatedAt = input.updatedAtOverride ?? (history.size > 0 ? stamps.at(-1)! : null);

  return {
    module: { updatedAt, hasData: history.size > 0, problems, recent: recent.slice(0, 8) },
    totals: {
      heldCount: summary.total.heldCount, totalContributions: summary.total.totalContributions, everCount: summary.total.everCount,
      setsWithResults, problemsWithResults: problemsWithResults.join(' · '),
    },
  };
}

/** Đọc dữ liệu trên đĩa. Thư mục: env CVRPLIB_DATA_DIR hoặc data/cvrplib. */
export function loadVrp() {
  const dir = process.env.CVRPLIB_DATA_DIR || join(process.cwd(), 'data/cvrplib');
  const { instances, history } = loadStore(dir);
  return buildVrp({
    instances, history, isMine: makeIsMine(identity), countTies: identity.countTies,
    config: modules.vrp, updatedAtOverride: process.env.CVRPLIB_UPDATED_AT || undefined,
  });
}
