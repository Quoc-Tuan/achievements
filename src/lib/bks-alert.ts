import type { BoundValue } from './cvrplib/types';
import type { Change } from './report';

const BOUNDS_URL = 'https://galgos.inf.puc-rio.br/cvrplib/en/bounds/';

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const num = (n: number) => nf.format(n);
const signed = (n: number) => `${n < 0 ? '−' : '+'}${num(Math.abs(n))}`;

/** CVRP "77,237"; VRPTW "36 xe · 78,657". */
export function fmtValue(v: BoundValue | null | undefined): string {
  if (!v || v.length === 0) return '—';
  return v.length === 2 ? `${num(v[0])} xe · ${num(v[1])}` : v.map(num).join(' · ');
}

/**
 * Chênh = BKS mới − BKS cũ của mình (âm = người kia tốt hơn).
 * VRPTW khác số xe: "−1 xe, +1,495 chi phí (+1.90%)"; còn lại: "−39 (−0.08%)". Phần trăm tính trên giá trị cũ của mình, theo chi phí.
 */
export function fmtDelta(mine: BoundValue | null | undefined, now: BoundValue | null | undefined): string {
  if (!mine || !now || mine.length === 0 || mine.length !== now.length) return '—';
  const dist = mine.length === 2 ? 1 : 0;
  const d = now[dist] - mine[dist];
  const pct = mine[dist] !== 0 ? ` (${d < 0 ? '−' : '+'}${Math.abs((d / mine[dist]) * 100).toFixed(2)}%)` : '';
  if (mine.length === 2 && now[0] !== mine[0]) {
    return `${signed(now[0] - mine[0])} xe, ${signed(d)} chi phí${pct}`;
  }
  return `${signed(d)}${pct}`;
}

/** Telegram (parse_mode=HTML) chỉ cần escape 3 ký tự này. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cleanName = (s: string) => s.replace(/^\s*(User|Team):\s*/i, '').replace(/\s+Reported by\b.*$/is, '').replace(/\s+/g, ' ').trim();
const short = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

const who = (c: Change) => (c.bks?.by ? short(esc(cleanName(c.bks.by))) : '?');
const MAX_LISTED = 15;

/** Tin nhắn (HTML) báo các instance mình vừa bị vượt BKS; null nếu không có. */
export function formatAlert(changes: Change[]): string | null {
  const lost = changes.filter((c) => c.kind === 'lost');
  if (lost.length === 0) return null;
  const link = (c: Change) => `<a href="${BOUNDS_URL}${c.boundsId}">lịch sử</a>`;
  const delta = (c: Change) => `Chênh: ${esc(fmtDelta(c.myBest, c.bks?.value))}`;
  const now = (c: Change) => `<b>${esc(fmtValue(c.bks?.value))}</b> (${who(c)})`;

  if (lost.length === 1) {
    const c = lost[0];
    return [`⚠️ <b>${esc(c.instance)}</b> bị vượt · ${link(c)}`, `Của bạn: ${esc(fmtValue(c.myBest))}`, `BKS mới: ${now(c)}`, delta(c)].join('\n');
  }
  const shown = lost.slice(0, MAX_LISTED).map((c) => [`<b>${esc(c.instance)}</b> · ${link(c)}`, `Của bạn: ${esc(fmtValue(c.myBest))} → BKS mới: ${now(c)}`, delta(c)].join('\n'));
  const more = lost.length > MAX_LISTED ? [`… và ${lost.length - MAX_LISTED} instance khác`] : [];
  return [`⚠️ <b>${lost.length} BKS của bạn bị vượt</b>`, ...shown, ...more].join('\n\n');
}
