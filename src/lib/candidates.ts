import { fmtDelta, fmtValue } from './bks-alert';
import { compareValues } from './cvrplib/parse';
import type { BoundRow, BoundValue } from './cvrplib/types';

export const SUBMIT_URL = 'https://galgos.inf.puc-rio.br/cvrplib/en/check/single';

export interface Entry {
  value: BoundValue;
  file: string;
  sentAt: string;
  status: 'pending' | 'confirmed' | 'superseded';
  reminded: boolean;
}
export interface State {
  entries: Record<string, Entry>;
  /** Khoá "tên file|mtime" của file lỗi đã báo, để không báo lại. */
  invalid: Record<string, true>;
}
export const emptyState = (): State => ({ entries: {}, invalid: {} });

/** BKS hiện tại = dòng có giá trị nhỏ nhất (hoà thì dòng sớm nhất). */
export function currentBks(rows: BoundRow[]): BoundRow | null {
  let best: BoundRow | null = null;
  for (const r of rows) {
    const c = best ? compareValues(r.value, best.value) : -1;
    if (c < 0 || (c === 0 && best && r.timestamp < best.timestamp)) best = r;
  }
  return best;
}

/** Có nên báo ứng viên này không: phải tốt hơn BKS hiện tại, và tốt hơn cả ứng viên đang chờ nộp (nếu có). */
export function shouldNotify(candidate: BoundValue, bks: BoundValue | null, entry: Entry | undefined): boolean {
  if (bks && compareValues(candidate, bks) >= 0) return false;
  if (entry && entry.status === 'pending' && compareValues(candidate, entry.value) >= 0) return false;
  return true;
}

export type Resolution = 'confirmed' | 'superseded' | 'remind' | null;

/** Xử lý ứng viên đang chờ nộp theo BKS mới nhất trên CVRPLIB. */
export function resolvePending(entry: Entry, best: BoundRow | null, isMine: (r: BoundRow) => boolean, now: Date, remindAfterMs: number): Resolution {
  if (best && compareValues(best.value, entry.value) <= 0) return isMine(best) ? 'confirmed' : 'superseded';
  if (!entry.reminded && now.getTime() - new Date(entry.sentAt).getTime() >= remindAfterMs) return 'remind';
  return null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const holder = (r: BoundRow | null) => (r ? esc((r.reporterName ?? r.reportedBy).replace(/\s+Reported by\b.*$/is, '').trim().slice(0, 60)) : '—');

export interface CandidateInfo {
  instance: string;
  problem: string;
  set: string;
  value: BoundValue;
  bks: BoundRow | null;
  bksMine: boolean;
  file: string;
}

export function candidateMessage(c: CandidateInfo): string {
  const cur = c.bks ? `${esc(fmtValue(c.bks.value))} (${c.bksMine ? 'yours' : holder(c.bks)})` : 'none yet';
  return [
    `🆕 <b>${esc(c.instance)}</b> · better than BKS, ready to submit`,
    `Candidate: <b>${esc(fmtValue(c.value))}</b>`,
    `Current BKS: ${cur}`,
    ...(c.bks ? [`Diff: ${esc(fmtDelta(c.bks.value, c.value))}`] : []),
    `Select: ${esc(c.problem.toUpperCase())} → ${esc(c.set)} → ${esc(c.instance)}`,
    `<a href="${SUBMIT_URL}">Open submit page</a> · file attached`,
  ].join('\n');
}

export const confirmedMessage = (instance: string, value: BoundValue) => `✅ <b>${esc(instance)}</b> · you now hold the BKS: <b>${esc(fmtValue(value))}</b>`;
export const supersededMessage = (instance: string, mine: BoundValue, best: BoundRow) =>
  `ℹ️ <b>${esc(instance)}</b> · candidate ${esc(fmtValue(mine))} is no longer needed: BKS is already ${esc(fmtValue(best.value))} (${holder(best)})`;
export const remindMessage = (instance: string, value: BoundValue, minutes: number) =>
  `⏰ <b>${esc(instance)}</b> · candidate ${esc(fmtValue(value))} still not submitted after ${minutes} min · <a href="${SUBMIT_URL}">submit page</a>`;
export const invalidMessage = (file: string, errors: string[]) => `⚠️ <b>${esc(file)}</b> · not sent, invalid solution file:\n${errors.map((e) => `• ${esc(e)}`).join('\n')}`;

/** Danh sách thư mục từ cấu hình: bỏ dòng trống, dòng '#' và trùng lặp; '~/' là thư mục home. */
export function parseDirs(raw: string, separator: string, home: string): string[] {
  const dirs = raw
    .split(separator)
    .map((d) => d.trim())
    .filter((d) => d && !d.startsWith('#'))
    .map((d) => (d.startsWith('~/') ? `${home}/${d.slice(2)}` : d).replace(/(?<=.)\/+$/, ''));
  return [...new Set(dirs)];
}
