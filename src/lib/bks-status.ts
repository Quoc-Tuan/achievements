import { compareValues } from './cvrplib/parse';
import type { BoundRow, BoundValue, HistoryFile, InstancesFile, ProblemId } from './cvrplib/types';

export type InstanceState = 'held' | 'lost' | 'none';
export type IsMine = (row: BoundRow) => boolean;

export interface StatusOptions {
  /** Dòng hoà với best-so-far có tính là đóng góp không (mặc định false). */
  countTies?: boolean;
}

export interface Contribution {
  boundId: number;
  value: BoundValue;
  timestamp: string;
  reportedBy: string;
}

export interface InstanceStatus {
  state: InstanceState;
  held: boolean;
  contributions: number;
  /** Dòng BKS hiện tại (null nếu lịch sử rỗng). */
  bks: BoundRow | null;
  /** Giá trị tốt nhất trong các dòng của mình. */
  bestMine: BoundRow | null;
  /** Lần đóng góp gần nhất (theo thời gian). */
  lastContribution: Contribution | null;
  contributionList: Contribution[];
}

/** Thứ tự thời gian tăng dần; cùng timestamp thì theo boundId (ổn định, xác định). */
export function chronological(rows: BoundRow[]): BoundRow[] {
  return [...rows].sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : a.boundId - b.boundId));
}

export function computeInstanceStatus(rows: BoundRow[], isMine: IsMine, opts: StatusOptions = {}): InstanceStatus {
  const countTies = opts.countTies ?? false;
  const ordered = chronological(rows);

  let best: BoundValue | null = null;
  const contributionList: Contribution[] = [];
  for (const row of ordered) {
    const cmp = best === null ? -1 : compareValues(row.value, best);
    if (isMine(row) && (cmp < 0 || (countTies && cmp === 0))) {
      contributionList.push({ boundId: row.boundId, value: row.value, timestamp: row.timestamp, reportedBy: row.reportedBy });
    }
    if (best === null || cmp < 0) best = row.value;
  }

  const bks = rows.find((r) => r.isBks) ?? null;
  const mine = rows.filter(isMine);
  const bestMine = mine.reduce<BoundRow | null>((b, r) => (b === null || compareValues(r.value, b.value) < 0 ? r : b), null);
  const held = bks !== null && isMine(bks);
  const contributions = contributionList.length;
  const state: InstanceState = held ? 'held' : contributions > 0 ? 'lost' : 'none';

  return {
    state,
    held,
    contributions,
    bks,
    bestMine,
    lastContribution: contributionList.at(-1) ?? null,
    contributionList,
  };
}

export interface Totals {
  instances: number;
  heldCount: number;
  totalContributions: number;
  /** held + lost */
  everCount: number;
}

const emptyTotals = (): Totals => ({ instances: 0, heldCount: 0, totalContributions: 0, everCount: 0 });

function add(t: Totals, s: InstanceStatus) {
  t.instances++;
  t.totalContributions += s.contributions;
  if (s.state === 'held') t.heldCount++;
  if (s.state !== 'none') t.everCount++;
}

export interface SetSummary extends Totals {
  id: string;
  items: { name: string; boundsId: number; status: InstanceStatus | null }[];
}
export interface ProblemSummary extends Totals {
  id: ProblemId;
  sets: SetSummary[];
}

/** Instance chưa có cache lịch sử -> status = null (không tính vào tổng nhưng vẫn đếm instances). */
export function summarize(
  instances: InstancesFile,
  getHistory: (boundsId: number) => HistoryFile | null,
  isMine: IsMine,
  opts: StatusOptions = {},
): { problems: ProblemSummary[]; total: Totals } {
  const total = emptyTotals();
  const problems = instances.problems.map((p): ProblemSummary => {
    const pt = emptyTotals();
    const sets = p.sets.map((s): SetSummary => {
      const st = emptyTotals();
      const list = s.instances.map((inst) => {
        const h = getHistory(inst.boundsId);
        const status = h ? computeInstanceStatus(h.rows, isMine, opts) : null;
        if (status) {
          add(st, status);
        } else {
          st.instances++;
        }
        return { name: inst.name, boundsId: inst.boundsId, status };
      });
      for (const k of Object.keys(st) as (keyof Totals)[]) pt[k] += st[k];
      return { id: s.id, ...st, items: list };
    });
    for (const k of Object.keys(pt) as (keyof Totals)[]) total[k] += pt[k];
    return { id: p.id, ...pt, sets };
  });
  return { problems, total };
}

export interface HolderEvent {
  type: 'gained' | 'improved' | 'lost';
  boundId: number;
  value: BoundValue;
  timestamp: string;
  /** Người báo (reportedBy) của dòng gây ra sự kiện. */
  by: string;
}

/**
 * Các lần đổi BKS liên quan tới mình, theo thời gian tăng dần.
 * - gained: dòng của mình cải thiện hẳn best-so-far khi người giữ trước đó không phải mình.
 * - improved: dòng của mình cải thiện hẳn khi mình đang giữ.
 * - lost: dòng của người khác cải thiện hẳn khi người giữ trước đó là mình.
 */
export function computeEvents(rows: BoundRow[], isMine: IsMine): HolderEvent[] {
  const events: HolderEvent[] = [];
  let best: BoundValue | null = null;
  let holderMine = false;
  for (const row of chronological(rows)) {
    if (best !== null && compareValues(row.value, best) >= 0) continue;
    const mine = isMine(row);
    if (mine) events.push({ type: holderMine ? 'improved' : 'gained', boundId: row.boundId, value: row.value, timestamp: row.timestamp, by: row.reportedBy });
    if (!mine && holderMine) events.push({ type: 'lost', boundId: row.boundId, value: row.value, timestamp: row.timestamp, by: row.reportedBy });
    best = row.value;
    holderMine = mine;
  }
  return events;
}
