import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadIdentity, makeIsMine, toPattern } from '../src/config/identity';
import { computeInstanceStatus, summarize } from '../src/lib/bks-status';
import { parseBoundsHistory } from '../src/lib/cvrplib/parse';
import type { BoundRow, BoundValue, HistoryFile, InstancesFile } from '../src/lib/cvrplib/types';
import { normalizeText } from '../src/lib/normalize';

let id = 0;
/** Tạo dòng: day = ngày trong tháng (thứ tự thời gian), who = tên người báo. */
function row(day: number, value: BoundValue, who: string, o: Partial<BoundRow> = {}): BoundRow {
  return {
    boundId: ++id, value, statuses: [], isBks: false, reportedBy: `User: ${who}`,
    reporterKind: 'user', reporterName: who, comment: '',
    timestamp: `2026-01-${String(day).padStart(2, '0')}T00:00:00`, ...o,
  };
}
/** Đánh dấu dòng tốt nhất (theo thứ tự cho sẵn: dòng cuối cùng về thời gian) là BKS. */
function withBks(rows: BoundRow[], idx: number): BoundRow[] {
  return rows.map((r, i) => ({ ...r, isBks: i === idx, statuses: i === idx ? ['BKS'] : [] }));
}
const isMine = makeIsMine({ patterns: [toPattern('tuan le')], matchOn: 'user', forceMine: [], forceNotMine: [] });

describe('normalizeText / isMine', () => {
  it('bỏ dấu, hoa thường, khoảng trắng', () => {
    expect(normalizeText('  Tuấn   LÊ  Đức ')).toBe('tuan le duc');
  });
  it('khớp có dấu và không dấu; forceMine/forceNotMine ưu tiên', () => {
    const r = row(1, [1], 'Tuấn Lê (Optima)');
    expect(isMine(r)).toBe(true);
    expect(isMine(row(1, [1], 'Someone Else'))).toBe(false);
    const m = makeIsMine({ patterns: [toPattern('tuan le')], matchOn: 'user', forceMine: [r.boundId], forceNotMine: [] });
    expect(m(r)).toBe(true);
    expect(makeIsMine({ patterns: [toPattern('tuan le')], matchOn: 'user', forceMine: [], forceNotMine: [r.boundId] })(r)).toBe(false);
    expect(makeIsMine({ patterns: [], matchOn: 'user', forceMine: [999], forceNotMine: [] })({ boundId: 999, reportedBy: 'x', reporterName: null })).toBe(true);
  });
});

describe('pattern văn bản thường và re:', () => {
  it('ngoặc là ký tự thường, bỏ dấu, không phân biệt hoa thường', () => {
    expect(toPattern('Tuấn Lê (Optima Lab)').test('tuan le (optima lab)')).toBe(true);
    expect(toPattern('Tuan Le (Optima Lab)').test('tuan le optima lab')).toBe(false);
  });
  it('re: là regex trên văn bản đã chuẩn hoá', () => {
    expect(toPattern('re:optima\\s+lab').test('x optima   lab')).toBe(true);
  });
});

describe('matchOn', () => {
  const base = { patterns: [toPattern('Tuan Le (Optima Lab)')], forceMine: [], forceNotMine: [] };
  // người nộp là người khác, nhưng comment nhắc tới mình
  const coauthor = { boundId: 1, reportedBy: 'User: Nam Dũng Hoang Reported by Nam Dũng Hoang, Tuan Le (Optima Lab)', reporterName: 'Nam Dũng Hoang' };
  const mine = { boundId: 2, reportedBy: 'User: Tuan Le (Optima Lab) Reported by ...', reporterName: 'Tuan Le (Optima Lab)' };
  const literature = { boundId: 3, reportedBy: 'From literature until 2025.', reporterName: null };
  it("'user': chỉ tên người nộp", () => {
    const m = makeIsMine({ ...base, matchOn: 'user' });
    expect(m(mine)).toBe(true);
    expect(m(coauthor)).toBe(false);
    expect(m(literature)).toBe(false);
  });
  it("'all': cả comment", () => {
    const m = makeIsMine({ ...base, matchOn: 'all' });
    expect(m(mine)).toBe(true);
    expect(m(coauthor)).toBe(true);
  });
  it('forceMine kéo dòng đồng tác giả về của mình', () => {
    expect(makeIsMine({ ...base, matchOn: 'user', forceMine: [1] })(coauthor)).toBe(true);
  });
});

describe('loadIdentity', () => {
  const base = { patterns: ['Tuấn Lê (Optima Lab)'], matchOn: 'user' as const, forceMine: [1], forceNotMine: [] as number[], countTies: false };
  it('mặc định chặt: pattern đầy đủ + matchOn user', () => {
    const id = loadIdentity({});
    expect(id.matchOn).toBe('user');
    expect(id.patterns[0].test('tuan le (optima lab)')).toBe(true);
  });
  it('đọc từ params', () => {
    const id = loadIdentity({}, base);
    expect(id.patterns[0].test('tuan le (optima lab)')).toBe(true);
    expect(id.forceMine).toEqual([1]);
  });
  it('env ghi đè params', () => {
    const id = loadIdentity({ IDENTITY_PATTERNS: 'foo; re:bar\\d', IDENTITY_MATCH_ON: 'all', IDENTITY_FORCE_MINE: '5, 6', IDENTITY_COUNT_TIES: 'true' }, base);
    expect(id.patterns).toHaveLength(2);
    expect(id.patterns[1].source).toBe('bar\\d');
    expect(id.matchOn).toBe('all');
    expect(id.forceMine).toEqual([5, 6]);
    expect(id.countTies).toBe(true);
  });
  it('biến môi trường rỗng (Actions chưa đặt) được bỏ qua', () => {
    const id = loadIdentity({ IDENTITY_PATTERNS: '', IDENTITY_MATCH_ON: '  ', IDENTITY_FORCE_MINE: '', IDENTITY_COUNT_TIES: '' }, base);
    expect(id.patterns).toHaveLength(1);
    expect(id.matchOn).toBe('user');
    expect(id.forceMine).toEqual([1]);
  });
  it('báo lỗi khi không có pattern hoặc matchOn sai', () => {
    expect(() => loadIdentity({}, { ...base, patterns: [] })).toThrow(/pattern/);
    expect(() => loadIdentity({ IDENTITY_MATCH_ON: 'x' }, base)).toThrow(/matchOn/);
  });
});

describe('computeInstanceStatus', () => {
  it('held: BKS là của mình', () => {
    const rows = withBks([row(1, [100], 'A'), row(2, [90], 'Tuan Le')], 1);
    const s = computeInstanceStatus(rows, isMine);
    expect(s).toMatchObject({ state: 'held', held: true, contributions: 1 });
    expect(s.lastContribution?.value).toEqual([90]);
  });
  it('lost: từng đóng góp nhưng người khác vượt', () => {
    const rows = withBks([row(1, [100], 'A'), row(2, [90], 'Tuan Le'), row(3, [80], 'B')], 2);
    const s = computeInstanceStatus(rows, isMine);
    expect(s).toMatchObject({ state: 'lost', held: false, contributions: 1 });
    expect(s.bks?.value).toEqual([80]);
    expect(s.bestMine?.value).toEqual([90]);
  });
  it('none: chưa đóng góp', () => {
    const s = computeInstanceStatus(withBks([row(1, [100], 'A'), row(2, [90], 'B')], 1), isMine);
    expect(s).toMatchObject({ state: 'none', contributions: 0, bestMine: null, lastContribution: null });
  });
  it('dòng đầu tiên của instance do mình nộp luôn tính', () => {
    const s = computeInstanceStatus(withBks([row(1, [100], 'Tuan Le')], 0), isMine);
    expect(s.contributions).toBe(1);
  });
  it('hoà với best-so-far: không tính mặc định, tính khi countTies', () => {
    const rows = withBks([row(1, [100], 'A'), row(2, [100], 'Tuan Le')], 0);
    expect(computeInstanceStatus(rows, isMine).contributions).toBe(0);
    expect(computeInstanceStatus(rows, isMine, { countTies: true }).contributions).toBe(1);
  });
  it('so sánh 2 chiều: ít xe hơn nhưng quãng đường dài hơn vẫn tốt hơn', () => {
    const rows = withBks([row(1, [29, 38000], 'A'), row(2, [28, 99999], 'Tuan Le')], 1);
    const s = computeInstanceStatus(rows, isMine);
    expect(s).toMatchObject({ state: 'held', contributions: 1 });
    // ngược lại: nhiều xe hơn dù quãng đường ngắn hơn thì KHÔNG tính
    const rows2 = withBks([row(1, [28, 99999], 'A'), row(2, [29, 100], 'Tuan Le')], 0);
    expect(computeInstanceStatus(rows2, isMine).contributions).toBe(0);
  });
  it('nhiều lần đóng góp liên tiếp đều tính', () => {
    const rows = withBks([row(1, [100], 'Tuan Le'), row(2, [95], 'Tuan Le'), row(3, [90], 'Tuan Le')], 2);
    const s = computeInstanceStatus(rows, isMine);
    expect(s.contributions).toBe(3);
    expect(s.contributionList.map((c) => c.value[0])).toEqual([100, 95, 90]);
  });
  it('dòng của mình không phải best-so-far thì không tính', () => {
    const rows = withBks([row(1, [80], 'A'), row(2, [90], 'Tuan Le'), row(3, [70], 'A')], 2);
    const s = computeInstanceStatus(rows, isMine);
    expect(s).toMatchObject({ state: 'none', contributions: 0 });
    expect(s.bestMine?.value).toEqual([90]);
  });
  it('không phụ thuộc thứ tự rows đầu vào (mới nhất ở trên) và xử lý cùng timestamp theo boundId', () => {
    const a = row(1, [100], 'A'), b = row(2, [90], 'Tuan Le'), c = row(3, [80], 'A');
    const rows = withBks([c, b, a], 0); // newest-first như trang CVRPLIB
    expect(computeInstanceStatus(rows, isMine).contributions).toBe(1);
    const t1 = row(5, [100], 'A'), t2 = row(5, [90], 'Tuan Le');
    expect(computeInstanceStatus(withBks([t2, t1], 0), isMine).contributions).toBe(1); // t1 (id nhỏ) đứng trước
  });
  it('lịch sử rỗng không crash', () => {
    expect(computeInstanceStatus([], isMine)).toMatchObject({ state: 'none', bks: null });
  });
});

describe('trên fixture thật', () => {
  const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
  it('bounds/816: BKS [29, 38151] của Tuan Le -> held, có đóng góp', () => {
    const h = parseBoundsHistory(fx('bounds-816.html'), 816, 'T');
    const s = computeInstanceStatus(h.rows, isMine);
    expect(s.state).toBe('held');
    expect(s.contributions).toBeGreaterThanOrEqual(1);
    expect(s.bks?.value).toEqual([29, 38151]);
  });
  it('cấu hình mặc định chặt nhận đúng dòng thật của bounds/816', () => {
    const strict = makeIsMine(loadIdentity({}));
    const h = parseBoundsHistory(fx('bounds-816.html'), 816, 'T');
    expect(strict(h.rows[0])).toBe(true);
    expect(computeInstanceStatus(h.rows, strict).state).toBe('held');
    // fixture khác (người nộp khác) không khớp
    const other = parseBoundsHistory(fx('bounds-300.html'), 300, 'T');
    expect(other.rows.some(strict)).toBe(false);
  });
  it('bounds/158 (literature): none', () => {
    const h = parseBoundsHistory(fx('bounds-158.html'), 158, 'T');
    expect(computeInstanceStatus(h.rows, isMine).state).toBe('none');
  });
});

describe('summarize', () => {
  it('tổng hợp theo set và bài toán; instance chưa cache vẫn được đếm', () => {
    const mk = (boundsId: number, rows: BoundRow[]): HistoryFile => ({ instance: `i${boundsId}`, boundsId, fetchedAt: 'T', rows });
    const hist = new Map<number, HistoryFile>([
      [1, mk(1, withBks([row(1, [9], 'Tuan Le')], 0))],
      [2, mk(2, withBks([row(1, [9], 'Tuan Le'), row(2, [8], 'B')], 1))],
      [3, mk(3, withBks([row(1, [9], 'B')], 0))],
    ]);
    const inst = (name: string, boundsId: number) => ({ name, boundsId, listBks: null });
    const file: InstancesFile = {
      fetchedAt: 'T',
      problems: [{ id: 'cvrp', sets: [{ id: 'X', instances: [inst('i1', 1), inst('i2', 2), inst('i3', 3), inst('i4', 4)] }] }],
    };
    const { problems, total } = summarize(file, (b) => hist.get(b) ?? null, isMine);
    expect(problems[0].sets[0]).toMatchObject({ id: 'X', instances: 4, heldCount: 1, totalContributions: 2, everCount: 2 });
    expect(problems[0].sets[0].items.map((i) => i.status?.state ?? null)).toEqual(['held', 'lost', 'none', null]);
    expect(total).toMatchObject({ instances: 4, heldCount: 1, everCount: 2 });
  });
});
