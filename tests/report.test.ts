import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeIsMine } from '../src/config/identity';
import { summarize } from '../src/lib/bks-status';
import { parseBoundsHistory } from '../src/lib/cvrplib/parse';
import type { BoundRow, HistoryFile, InstancesFile } from '../src/lib/cvrplib/types';
import { diffSummaries, formatReport, formatValue } from '../src/lib/report';
import { toPattern } from '../src/config/identity';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const isMine = makeIsMine({ patterns: [toPattern('Tuan Le (Optima Lab)')], matchOn: 'user', forceMine: [], forceNotMine: [] });

const h816 = parseBoundsHistory(fx('bounds-816.html'), 816, 'T');
const h158 = parseBoundsHistory(fx('bounds-158.html'), 158, 'T');
const instances: InstancesFile = {
  fetchedAt: 'T',
  problems: [
    { id: 'vrptw', sets: [{ id: 'XTW', instances: [{ name: 'XTW-n655', boundsId: 816, listBks: [29, 38151] }] }] },
    { id: 'cvrp', sets: [{ id: 'X', instances: [{ name: 'X-n101-k25', boundsId: 158, listBks: [27591] }] }] },
  ],
};
const sum = (hs: HistoryFile[]) => summarize(instances, (id) => hs.find((h) => h.boundsId === id) ?? null, isMine);

/** Người khác nộp lời giải tốt hơn: dòng mới nhất, thành BKS, dòng BKS cũ mất cờ. */
function beatenBy(h: HistoryFile): HistoryFile {
  const row: BoundRow = {
    boundId: 9999, value: [29, 38000], statuses: ['BKS'], isBks: true,
    reportedBy: 'User: Rival Lab (Somewhere) method X', reporterKind: 'user', reporterName: 'Rival Lab (Somewhere)',
    comment: 'method X', timestamp: '2026-12-18T00:00:00',
  };
  return { ...h, rows: [row, ...h.rows.map((r) => ({ ...r, isBks: false, statuses: r.statuses.filter((s) => s !== 'BKS') }))] };
}

describe('diffSummaries / formatReport', () => {
  it('held -> lost khi bị vượt', () => {
    const b = sum([h816, h158]);
    const a = sum([beatenBy(h816), h158]);
    const changes = diffSummaries(b.problems, a.problems);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: 'lost', instance: 'XTW-n655', beforeState: 'held', afterState: 'lost', myBest: [29, 38151] });
    expect(changes[0].bks?.value).toEqual([29, 38000]);
    const md = formatReport(changes, b.total, a.total, '2026-12-18');
    expect(md).toContain('Bị vượt (held → lost): 1');
    expect(md).toContain('29 xe · 38.151');
    expect(md).toContain('29 xe · 38.000');
    expect(md).toContain('Rival Lab');
  });
  it('lost -> held: lấy lại BKS', () => {
    const b = sum([beatenBy(h816), h158]);
    const a = sum([h816, h158]);
    expect(diffSummaries(b.problems, a.problems)[0]).toMatchObject({ kind: 'gained', beforeState: 'lost', afterState: 'held' });
  });
  it('không đổi gì -> không có thay đổi', () => {
    const s = sum([h816, h158]);
    const changes = diffSummaries(s.problems, s.problems);
    expect(changes).toEqual([]);
    expect(formatReport(changes, s.total, s.total, 'd')).toContain('Không có thay đổi');
  });
  it('lần crawl đầu (trước chưa có lịch sử) không tạo nhiễu', () => {
    expect(diffSummaries(sum([]).problems, sum([h816, h158]).problems)).toEqual([]);
  });
  it('số đóng góp giảm được cảnh báo (CVRPLIB sửa dữ liệu)', () => {
    const trimmed: HistoryFile = { ...h816, rows: h816.rows.filter((r) => !isMine(r) || r.isBks) };
    const b = sum([h816]);
    const a = sum([trimmed]);
    const c = diffSummaries(b.problems, a.problems);
    if (b.total.totalContributions !== a.total.totalContributions) {
      expect(c[0].kind).toBe('contributions');
      expect(formatReport(c, b.total, a.total, 'd')).toContain('⚠️');
    }
  });
  it('formatValue', () => {
    expect(formatValue([27591])).toBe('27.591');
    expect(formatValue([29, 38151])).toBe('29 xe · 38.151');
    expect(formatValue(null)).toBe('—');
  });
});
