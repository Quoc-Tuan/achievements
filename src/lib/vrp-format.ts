import type { Status, ValueKind, VrpInstance, VrpSet } from './vrp-types';

/** Dùng chung cho build (Astro) và trình duyệt (island) để HTML panel chi tiết luôn giống nhau. */

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
export const formatNumber = (n: number) => nf.format(n);

/** CVRP "16,876"; VRPTW "29 veh · 38,151". */
export function formatValue(v: number[] | null | undefined, kind: ValueKind): string {
  if (!v || v.length === 0) return '—';
  if (kind === 'vehicles-distance' && v.length === 2) return `${formatNumber(v[0])} veh · ${formatNumber(v[1])}`;
  return v.map(formatNumber).join(' · ');
}

/** CVRPLIB naive timestamp "2026-12-17T07:10:02" -> "2026-12-17" (no time-zone conversion). */
export function formatDate(ts: string): string {
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : ts;
}
export function formatDateTime(ts: string): string {
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : ts;
}

const VN_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function vnParts(d: Date): (t: string) => string {
  const parts = VN_TIME.formatToParts(d);
  return (t) => parts.find((p) => p.type === t)?.value ?? '';
}

/** Update instant (ISO UTC) -> Vietnam time "2026-12-17 14:10 UTC+7". */
export function formatInstant(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const g = vnParts(d);
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')} UTC+7`;
}

/** CVRPLIB naive timestamp (UTC) "2026-12-17T07:10:02" -> "2026-12-17 14:10:02 UTC+7". */
export function formatEventTime(ts: string): string {
  const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(ts) ? ts : `${ts.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  const g = vnParts(d);
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')} UTC+7`;
}

export const STATUS_LABEL: Record<Status, string> = { held: 'Holding BKS', lost: 'Was BKS', none: 'None yet' };

/** Bỏ nhãn "User:" / "Team:" ở đầu text reportedBy khi hiển thị. */
export const stripReporterLabel = (s: string) => s.replace(/^\s*(User|Team):\s*/i, '');

export function shorten(s: string, max = 40): string {
  const t = stripReporterLabel(s).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const DOWNLOAD_URL = 'https://galgos.inf.puc-rio.br/cvrplib/en/download/bound/';

export function cellLabel(inst: VrpInstance, total: number): string {
  return `${inst.name}, #${inst.index} of ${total}, ${STATUS_LABEL[inst.status]}${inst.optimal ? ', proven optimal' : ''}`;
}

/** HTML panel chi tiết (specs 4.6). Mọi chuỗi động đều được escape. */
export function renderDetailHtml(inst: VrpInstance, set: VrpSet, kind: ValueKind): string {
  const e = escapeHtml;
  const rows: [string, string, string?][] = [];
  // Every row is always rendered ("—" when empty) so the panel keeps the same height for any instance.
  rows.push(['Customers (n)', inst.n !== null ? String(inst.n) : '—']);
  rows.push(['Min. vehicles (k)', inst.k !== null ? String(inst.k) : '—']);
  rows.push(['Current BKS', inst.bks ? formatValue(inst.bks.value, kind) : '—']);
  rows.push(['My best', formatValue(inst.myBest?.value, kind)]);
  rows.push(['BKS contributions', String(inst.contributions)]);
  if (inst.status === 'lost' && inst.bks) rows.push(['BKS holder', e(shorten(inst.bks.holder)), inst.bks.holder]);
  else rows.push(['BKS holder', '—']);

  const dl = rows
    .map(([k, v, title]) => `<div><dt>${e(k)}</dt><dd${title ? ` title="${e(title)}"` : ''}>${k === 'BKS holder' ? v : e(v)}</dd></div>`)
    .join('');

  // One slot at the bottom (fixed height in CSS): contribution info, or the "no history" note, never both.
  const last = !inst.hasHistory
    ? '<p class="detail-last detail-note">History could not be loaded.</p>'
    : inst.lastContribution
    ? `<p class="detail-last">Last contribution: ${formatDate(inst.lastContribution.timestamp)} · <a href="${DOWNLOAD_URL}${inst.lastContribution.boundId}" rel="noopener">Download solution</a></p>`
    : '<p class="detail-last">Last contribution: —</p>';
  const post = inst.post ? `<p class="detail-post">Post: <a href="${e(inst.post.url)}">${e(inst.post.title)}</a></p>` : '';

  return (
    `<p class="mono-label">#${inst.index} / ${set.total}</p>` +
    `<h3 class="detail-name"><a href="${e(inst.boundsUrl)}" target="_blank" rel="noopener">${e(inst.name)}</a></h3>` +
    `<p><span class="badge badge-${inst.status}">${STATUS_LABEL[inst.status]}</span>${inst.optimal ? ' <span class="badge badge-optimal">Proven optimal</span>' : ''}</p>` +
    `<dl class="detail-grid">${dl}</dl>` +
    last +
    post
  );
}
