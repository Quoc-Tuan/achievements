import type { InstanceStatus, ProblemSummary } from './bks-status';
import type { BoundValue } from './cvrplib/types';

export type ChangeKind = 'lost' | 'gained' | 'contributions';

export interface Change {
  kind: ChangeKind;
  problem: string;
  set: string;
  instance: string;
  boundsId: number;
  beforeState: InstanceStatus['state'];
  afterState: InstanceStatus['state'];
  beforeContributions: number;
  afterContributions: number;
  /** Giá trị tốt nhất của mình (sau). */
  myBest: BoundValue | null;
  /** BKS hiện tại (sau) và người giữ. */
  bks: { value: BoundValue; by: string } | null;
}

const flat = (ps: ProblemSummary[]) =>
  ps.flatMap((p) => p.sets.flatMap((s) => s.items.map((it) => ({ problem: p.id, set: s.id, ...it }))));

/**
 * So sánh trạng thái trước/sau. Instance chưa có lịch sử ở bản "trước" (lần crawl đầu) bị bỏ qua
 * để không tạo nhiễu; instance mất lịch sử ở bản "sau" cũng bỏ qua.
 */
export function diffSummaries(before: ProblemSummary[], after: ProblemSummary[]): Change[] {
  const prev = new Map(flat(before).map((i) => [i.boundsId, i.status]));
  const changes: Change[] = [];
  for (const it of flat(after)) {
    const b = prev.get(it.boundsId);
    const a = it.status;
    if (!b || !a) continue;
    let kind: ChangeKind | null = null;
    if (b.state === 'held' && a.state !== 'held') kind = 'lost';
    else if (b.state !== 'held' && a.state === 'held') kind = 'gained';
    else if (b.contributions !== a.contributions) kind = 'contributions';
    if (!kind) continue;
    changes.push({
      kind,
      problem: it.problem,
      set: it.set,
      instance: it.name,
      boundsId: it.boundsId,
      beforeState: b.state,
      afterState: a.state,
      beforeContributions: b.contributions,
      afterContributions: a.contributions,
      myBest: a.bestMine?.value ?? null,
      bks: a.bks ? { value: a.bks.value, by: a.bks.reportedBy } : null,
    });
  }
  return changes;
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** CVRP: "27.591"; VRPTW: "29 xe · 38.151". */
export function formatValue(v: BoundValue | null): string {
  if (!v) return '—';
  return v.length === 2 ? `${group(v[0])} xe · ${group(v[1])}` : v.map(group).join(' · ');
}

const BOUNDS_URL = 'https://galgos.inf.puc-rio.br/cvrplib/en/bounds/';
const link = (c: Change) => `[${c.instance}](${BOUNDS_URL}${c.boundsId})`;
const short = (s: string, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export interface Totals {
  heldCount: number;
  totalContributions: number;
  everCount: number;
}

export function formatReport(changes: Change[], before: Totals, after: Totals, date: string): string {
  const lost = changes.filter((c) => c.kind === 'lost');
  const gained = changes.filter((c) => c.kind === 'gained');
  const contrib = changes.filter((c) => c.kind === 'contributions');
  const L: string[] = [`# Báo cáo thay đổi BKS (${date})`, ''];
  L.push(
    '| | Trước | Sau |', '|---|---:|---:|',
    `| Đang giữ BKS | ${before.heldCount} | ${after.heldCount} |`,
    `| Tổng đóng góp | ${before.totalContributions} | ${after.totalContributions} |`,
    `| Từng giữ (held + lost) | ${before.everCount} | ${after.everCount} |`, '',
  );
  if (changes.length === 0) {
    L.push('Không có thay đổi nào về trạng thái của bạn.');
    return L.join('\n') + '\n';
  }
  if (lost.length) {
    L.push(`## Bị vượt (held → lost): ${lost.length}`, '');
    for (const c of lost) {
      L.push(`- ${link(c)} (${c.problem.toUpperCase()}/${c.set}): của bạn ${formatValue(c.myBest)}, BKS mới ${formatValue(c.bks?.value ?? null)} bởi ${short(c.bks?.by ?? '?')}`);
    }
    L.push('');
  }
  if (gained.length) {
    L.push(`## Đạt BKS được CVRPLIB ghi nhận: ${gained.length}`, '');
    for (const c of gained) L.push(`- ${link(c)} (${c.problem.toUpperCase()}/${c.set}): ${formatValue(c.bks?.value ?? null)} (trước: ${c.beforeState})`);
    L.push('');
  }
  if (contrib.length) {
    L.push(`## Số đóng góp thay đổi: ${contrib.length}`, '');
    for (const c of contrib) {
      const d = c.afterContributions - c.beforeContributions;
      const warn = d < 0 ? ' ⚠️ giảm: có thể CVRPLIB sửa dữ liệu hoặc pattern nhận diện thay đổi' : '';
      L.push(`- ${link(c)}: ${c.beforeContributions} → ${c.afterContributions} (${d > 0 ? '+' : ''}${d})${warn}`);
    }
    L.push('');
  }
  return L.join('\n');
}
