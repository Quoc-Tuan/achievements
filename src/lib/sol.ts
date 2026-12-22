import type { BoundValue } from './cvrplib/types';

/** File lời giải .sol của CVRPLIB: các dòng "Route #k: a b c ..." rồi "Cost N". Khách hàng đánh số từ 1. */
export interface Sol {
  routes: number[][];
  cost: number | null;
}

export function parseSol(text: string): Sol {
  const routes: number[][] = [];
  let cost: number | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const r = line.match(/^Route\s*#?\s*\d+\s*:\s*(.*)$/i);
    if (r) {
      routes.push(r[1].split(/\s+/).filter(Boolean).map(Number));
      continue;
    }
    const c = line.match(/^Cost\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/i);
    if (c) cost = Number(c[1]);
  }
  return { routes, cost };
}

/** Tên instance xuất hiện trong tên file (không dính vào chữ/số xung quanh); chọn tên dài nhất. */
export function matchInstance(filename: string, names: string[]): string | null {
  let best: string | null = null;
  for (const n of names) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^A-Za-z0-9])${esc}([^A-Za-z0-9]|$)`).test(filename) && (!best || n.length > best.length)) best = n;
  }
  return best;
}

/** Số khách hàng theo tên instance: X/XL/XTW "-nN" gồm cả kho (N-1); Homberger "R1_8_9" = 800; còn lại không biết. */
export function expectedCustomers(name: string): number | null {
  const n = name.match(/-n(\d+)/)?.[1];
  if (n) return Number(n) - 1;
  const h = name.match(/^(?:R|C|RC)[12]_(\d+)_\d+$/)?.[1];
  return h ? Number(h) * 100 : null;
}

/** Trả về danh sách lỗi (rỗng = hợp lệ ở mức cấu trúc). Chi phí vẫn do CVRPLIB kiểm tra chính thức. */
export function validateSol(sol: Sol, customers: number | null): string[] {
  const errs: string[] = [];
  if (sol.routes.length === 0) errs.push('no routes');
  if (sol.cost === null) errs.push('missing "Cost" line');
  if (sol.routes.some((r) => r.length === 0 || r.some((x) => !Number.isInteger(x) || x < 1))) errs.push('invalid customer id (must be integers >= 1, no depot)');
  if (customers !== null && errs.length === 0) {
    const seen = new Map<number, number>();
    for (const r of sol.routes) for (const x of r) seen.set(x, (seen.get(x) ?? 0) + 1);
    const dup = [...seen].filter(([, k]) => k > 1).map(([x]) => x);
    const missing: number[] = [];
    for (let i = 1; i <= customers; i++) if (!seen.has(i)) missing.push(i);
    const extra = [...seen.keys()].filter((x) => x > customers);
    if (dup.length) errs.push(`customers visited more than once: ${dup.slice(0, 5).join(', ')}${dup.length > 5 ? '…' : ''}`);
    if (missing.length) errs.push(`customers not visited: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''} (${missing.length})`);
    if (extra.length) errs.push(`unknown customer ids: ${extra.slice(0, 5).join(', ')}`);
  }
  return errs;
}

/** Giá trị để so sánh với BKS, theo tiêu chuẩn của bộ: 2 chỉ số ([số route, chi phí], ít route hơn thắng) hoặc 1 chỉ số ([chi phí]). */
export function solValue(sol: Sol, valueLength: number): BoundValue {
  return valueLength === 2 ? [sol.routes.length, sol.cost ?? NaN] : [sol.cost ?? NaN];
}
