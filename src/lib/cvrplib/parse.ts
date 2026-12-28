import * as cheerio from 'cheerio';
import type { BoundRow, BoundValue, HistoryFile, InstanceSet, InstanceRef } from './types';

export class ParseError extends Error {}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** "$29 / 38{,}151$" -> [29, 38151]; "$27{,}591$" -> [27591]; "$—$" -> null. */
export function parseValue(raw: string): BoundValue | null {
  const s = squash(raw).replace(/\$/g, '').replace(/\{,\}/g, '').replace(/,/g, '').trim();
  if (!s || s === '—' || s === '-') return null;
  const parts = s.split('/').map((p) => p.trim());
  const nums = parts.map((p) => (/^-?\d+(\.\d+)?$/.test(p) ? Number(p) : NaN));
  if (nums.some(Number.isNaN)) throw new ParseError(`Không parse được value: "${raw}"`);
  return nums;
}

/** So sánh từ điển: <0 nếu a tốt hơn b (nhỏ hơn). */
export function compareValues(a: BoundValue, b: BoundValue): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** "2026/12/17 07:10:02" -> "2026-12-17T07:10:02" */
export function parseTimestamp(raw: string): string {
  const m = squash(raw).match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) throw new ParseError(`Timestamp lạ: "${raw}"`);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

export interface ParsedList {
  sets: InstanceSet[];
}

/** Trang danh sách: các dòng "Set X" (tr.table-row-group) theo sau là các dòng instance thuộc set đó (tr.set-N; layout cũ: tr#set-N). */
export function parseInstanceList(html: string): ParsedList {
  const $ = cheerio.load(html);
  const sets: InstanceSet[] = [];
  const byTarget = new Map<string, InstanceSet>();

  $('table tbody tr').each((_, el) => {
    const tr = $(el);
    if (tr.hasClass('table-row-group')) {
      const id = squash(tr.find('strong').first().text());
      const target = tr.find('[data-bs-target]').first().attr('data-bs-target')?.replace(/^[#.]/, '');
      if (!id || !target) throw new ParseError('Dòng set thiếu tên hoặc data-bs-target');
      const set: InstanceSet = { id, instances: [] };
      sets.push(set);
      byTarget.set(target, set);
      return;
    }
    const classes = (tr.attr('class') ?? '').split(/\s+/);
    const key = [tr.attr('id') ?? '', ...classes].find((k) => byTarget.has(k));
    if (!key) return;
    const tds = tr.children('td');
    const name = squash(tds.eq(0).text());
    if (tds.length === 1 || /^No instances/i.test(name)) return; // set rỗng: dòng placeholder
    const href = tr.find('a[href*="/bounds/"]').attr('href');
    const boundsId = Number(href?.match(/\/bounds\/(\d+)/)?.[1]);
    if (!name || !Number.isInteger(boundsId)) {
      throw new ParseError(`Instance "${name}" thiếu link bounds (cần báo lại người dùng)`);
    }
    const bksText = tds.eq(4).find('span').first().text() || tds.eq(4).text();
    const inst: InstanceRef = { name, boundsId, listBks: parseValue(bksText) };
    byTarget.get(key)!.instances.push(inst);
  });

  if (sets.length === 0) throw new ParseError('Không tìm thấy set nào');
  if (sets.every((s) => s.instances.length === 0)) {
    throw new ParseError('Không đọc được instance nào (CVRPLIB đổi cấu trúc trang?)');
  }
  return { sets };
}

/** Trang lịch sử bound. Kiểm tra an toàn: ≥1 dòng và đúng 1 dòng BKS. */
export function parseBoundsHistory(html: string, boundsId: number, fetchedAt: string): HistoryFile {
  const $ = cheerio.load(html);
  const instance = squash($('h4 .font-monospace').first().text());
  if (!instance) throw new ParseError('Không thấy tên instance');

  const rows: BoundRow[] = [];
  $('table tbody tr').each((_, el) => {
    const tds = $(el).children('td');
    if (tds.length < 5) throw new ParseError('Dòng bound không đủ 5 cột');
    const value = parseValue(tds.eq(0).text());
    if (!value) throw new ParseError('Dòng bound không có value');
    const statuses = tds.eq(1).find('.badge').map((_, b) => squash($(b).text())).get();

    const cell = tds.eq(2);
    const label = cell.find('strong').first();
    const labelText = squash(label.text()).replace(/:$/, '').toLowerCase();
    const reporterKind = labelText === 'user' ? 'user' : labelText === 'team' ? 'team' : null;
    const reporterName = reporterKind
      ? squash(label.parent().text()).replace(/^(User|Team):\s*/i, '') || null
      : null;
    const comment = squash(cell.find('.bound-comment').text());

    const dl = tds.eq(4).find('a[href*="/download/bound/"]').attr('href');
    const boundId = Number(dl?.match(/\/download\/bound\/(\d+)/)?.[1]);
    if (!Number.isInteger(boundId)) throw new ParseError('Dòng bound không có link solution');

    rows.push({
      boundId,
      value,
      statuses,
      isBks: statuses.includes('BKS'),
      reportedBy: squash(cell.text()),
      reporterKind,
      reporterName,
      comment,
      timestamp: parseTimestamp(tds.eq(3).text()),
    });
  });

  if (rows.length === 0) throw new ParseError(`${instance}: không có dòng nào`);
  const bks = rows.filter((r) => r.isBks).length;
  if (bks !== 1) throw new ParseError(`${instance}: có ${bks} dòng BKS (cần đúng 1)`);
  return { instance, boundsId, fetchedAt, rows };
}
