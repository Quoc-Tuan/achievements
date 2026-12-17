import type { InstanceSet, ProblemId } from './types';

export type SetSelection = Record<ProblemId, string[] | 'all'>;

const PROBLEMS: ProblemId[] = ['cvrp', 'vrptw'];

/** "cvrp=X,AGS,XL;vrptw=all" -> chỉ các bài toán được nhắc tới. */
export function parseSetSelection(raw: string | undefined): Partial<SetSelection> {
  const out: Partial<SetSelection> = {};
  for (const part of (raw ?? '').split(';').map((s) => s.trim()).filter(Boolean)) {
    const [name, list] = part.split('=').map((s) => s.trim());
    if (!PROBLEMS.includes(name as ProblemId) || list === undefined) {
      throw new Error(`CRAWL_SETS: không hiểu "${part}" (dạng đúng: cvrp=X,AGS;vrptw=all)`);
    }
    const items = list.split(',').map((s) => s.trim()).filter(Boolean);
    out[name as ProblemId] = items.length === 1 && ['all', '*'].includes(items[0].toLowerCase()) ? 'all' : items;
  }
  return out;
}

export function loadSetSelection(env: Record<string, string | undefined>, params: { sets: Record<string, string[] | string> }): SetSelection {
  const norm = (v: string[] | string | undefined): string[] | 'all' => {
    if (v === undefined) return 'all';
    if (typeof v === 'string') return v.toLowerCase() === 'all' ? 'all' : [v];
    return v.length === 1 && v[0].toLowerCase() === 'all' ? 'all' : v;
  };
  const fromEnv = parseSetSelection(env.CRAWL_SETS?.trim() ? env.CRAWL_SETS : undefined);
  return {
    cvrp: fromEnv.cvrp ?? norm(params.sets.cvrp),
    vrptw: fromEnv.vrptw ?? norm(params.sets.vrptw),
  };
}

/** Lọc các bộ theo lựa chọn, giữ đúng thứ tự trang CVRPLIB. `missing` = bộ được chọn nhưng không có trên trang. */
export function selectSets(sets: InstanceSet[], selection: string[] | 'all'): { sets: InstanceSet[]; missing: string[] } {
  if (selection === 'all') return { sets, missing: [] };
  const present = new Set(sets.map((s) => s.id));
  return { sets: sets.filter((s) => selection.includes(s.id)), missing: selection.filter((id) => !present.has(id)) };
}
