import { compareValues } from './parse';
import type { BoundValue, HistoryFile, InstanceRef } from './types';

export interface RefreshOptions {
  full: boolean;
  maxAgeDays: number;
  now: Date;
}

/** Quyết định có cần tải lại bounds của instance không (crawl tăng dần). */
export function needsRefresh(inst: InstanceRef, cache: HistoryFile | null, o: RefreshOptions): string | null {
  if (o.full) return 'full';
  if (!cache) return 'no-cache';
  const cachedBks = cache.rows.find((r) => r.isBks)?.value ?? null;
  if (!sameValue(inst.listBks, cachedBks)) return 'bks-changed';
  const ageDays = (o.now.getTime() - new Date(cache.fetchedAt).getTime()) / 86_400_000;
  if (!(ageDays <= o.maxAgeDays)) return 'stale';
  return null;
}

function sameValue(a: BoundValue | null, b: BoundValue | null): boolean {
  if (!a || !b) return a === b;
  return compareValues(a, b) === 0;
}

/** So sánh nội dung JSON bỏ qua trường fetchedAt. */
export function sameIgnoringFetchedAt(a: unknown, b: unknown): boolean {
  const strip = (_: string, v: unknown) => (_ === 'fetchedAt' ? undefined : v);
  return JSON.stringify(a, strip) === JSON.stringify(b, strip);
}
