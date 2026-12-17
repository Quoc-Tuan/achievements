import type { Status, ValueKind, VrpInstance, VrpSet } from './vrp-types';

/** Dùng chung cho build (Astro) và trình duyệt (island) để HTML panel chi tiết luôn giống nhau. */

const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
export const formatNumber = (n: number) => nf.format(n);

/** CVRP "16.876"; VRPTW "29 xe · 38.151". */
export function formatValue(v: number[] | null | undefined, kind: ValueKind): string {
  if (!v || v.length === 0) return '—';
  if (kind === 'vehicles-distance' && v.length === 2) return `${formatNumber(v[0])} xe · ${formatNumber(v[1])}`;
  return v.map(formatNumber).join(' · ');
}

/** Timestamp naive của CVRPLIB "2026-12-17T07:10:02" -> "17/12/2026" (không đổi múi giờ). */
export function formatDate(ts: string): string {
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ts;
}
export function formatDateTime(ts: string): string {
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : ts;
}

/** Thời điểm cập nhật (ISO UTC) -> giờ Việt Nam "17/12/2026 14:10". */
export function formatInstant(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
}

export const STATUS_LABEL: Record<Status, string> = { held: 'Đang giữ BKS', lost: 'Từng là BKS', none: 'Chưa có' };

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
  return `${inst.name}, #${inst.index} trên ${total}, ${STATUS_LABEL[inst.status]}`;
}

/** HTML panel chi tiết (specs 4.6). Mọi chuỗi động đều được escape. */
export function renderDetailHtml(inst: VrpInstance, set: VrpSet, kind: ValueKind): string {
  const e = escapeHtml;
  const rows: [string, string, string?][] = [];
  if (inst.n !== null) rows.push(['Số khách (n)', String(inst.n)]);
  if (inst.k !== null) rows.push(['Số xe tối thiểu (k)', String(inst.k)]);
  rows.push(['BKS hiện tại', inst.bks ? formatValue(inst.bks.value, kind) : '—']);
  rows.push(['Tốt nhất của tôi', formatValue(inst.myBest?.value, kind)]);
  rows.push(['Lượt đóng góp BKS', String(inst.contributions)]);
  if (inst.status === 'lost' && inst.bks) rows.push(['Người giữ BKS', e(shorten(inst.bks.holder)), inst.bks.holder]);

  const dl = rows
    .map(([k, v, title]) => `<div><dt>${e(k)}</dt><dd${title ? ` title="${e(title)}"` : ''}>${k === 'Người giữ BKS' ? v : e(v)}</dd></div>`)
    .join('');

  const last = inst.lastContribution
    ? `<p class="detail-last">Lần đóng góp gần nhất: ${formatDate(inst.lastContribution.timestamp)} · <a href="${DOWNLOAD_URL}${inst.lastContribution.boundId}" rel="noopener">Tải lời giải</a></p>`
    : '';
  const post = inst.post ? `<p class="detail-post">Bài viết: <a href="${e(inst.post.url)}">${e(inst.post.title)}</a></p>` : '';
  const nohist = !inst.hasHistory ? '<p class="detail-note">Chưa tải được lịch sử.</p>' : '';

  return (
    `<p class="mono-label">#${inst.index} / ${set.total}</p>` +
    `<h3 class="detail-name"><a href="${e(inst.boundsUrl)}" target="_blank" rel="noopener">${e(inst.name)}</a></h3>` +
    `<p><span class="badge badge-${inst.status}">${STATUS_LABEL[inst.status]}</span></p>` +
    nohist +
    `<dl class="detail-grid">${dl}</dl>` +
    last +
    post
  );
}
