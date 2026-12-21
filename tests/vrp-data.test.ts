import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeIsMine, toPattern } from '../src/config/identity';
import { modules } from '../src/config/modules';
import { computeEvents } from '../src/lib/bks-status';
import { parseBoundsHistory, parseInstanceList } from '../src/lib/cvrplib/parse';
import type { BoundRow, HistoryFile, InstancesFile } from '../src/lib/cvrplib/types';
import { buildVrp, defaultIndex, gridCols, gridColsWide, orderSets, parseNameParams } from '../src/lib/vrp-data';
import { escapeHtml, formatDate, formatEventTime, formatInstant, formatValue, renderDetailHtml, shorten } from '../src/lib/vrp-format';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const isMine = makeIsMine({ patterns: [toPattern('Tuan Le (Optima Lab)')], matchOn: 'user', forceMine: [], forceNotMine: [] });

const cvrp = parseInstanceList(fx('list-cvrp.html'));
const vrptw = parseInstanceList(fx('list-vrptw.html'));
const instances: InstancesFile = {
  fetchedAt: '2026-12-17T00:00:00.000Z',
  problems: [{ id: 'cvrp', sets: cvrp.sets }, { id: 'vrptw', sets: vrptw.sets }],
};
const h816 = parseBoundsHistory(fx('bounds-816.html'), 816, '2026-12-17T07:00:00.000Z');
const h158 = parseBoundsHistory(fx('bounds-158.html'), 158, '2026-12-17T07:00:00.000Z');
const history = new Map<number, HistoryFile>([[816, h816], [158, h158]]);
const explicit = { ...modules.vrp, sets: { cvrp: ['X', 'XL', 'Golden', 'Li'], vrptw: ['XTW'] } };
const build = (hist = history, over = {}) => buildVrp({ instances, history: hist, isMine, countTies: false, config: explicit, ...over });

describe('buildVrp', () => {
  const { module, totals } = build();
  const x = module.problems.find((p) => p.id === 'cvrp')!.sets.find((s) => s.id === 'X')!;
  it('bộ X: 100 ô, 10 cột, đúng thứ tự trang CVRPLIB', () => {
    expect(x.total).toBe(100);
    expect(x.cols).toBe(10);
    expect(x.instances[0]).toMatchObject({ name: 'X-n101-k25', index: 1, n: 101, k: 25 });
    expect(x.instances.at(-1)).toMatchObject({ name: 'X-n1001-k43', index: 100 });
    expect(x.instances[0].boundsUrl).toBe('https://galgos.inf.puc-rio.br/cvrplib/en/bounds/158');
  });
  it('instance thiếu history: none, hasHistory=false; có history thì đúng trạng thái', () => {
    expect(x.instances[1]).toMatchObject({ status: 'none', hasHistory: false, bks: null });
    expect(x.instances[0]).toMatchObject({ status: 'none', hasHistory: true });
    const t = module.problems.find((p) => p.id === 'vrptw')!.sets.find((s) => s.id === 'XTW')!;
    const i = t.instances.find((i) => i.name === 'XTW-n655')!;
    expect(i).toMatchObject({ status: 'held', hasHistory: true, myBest: { value: [29, 38151] } });
    expect(t.defaultIndex).toBe(t.instances.indexOf(i));
  });
  it('tổng: held 1; bộ có kết quả đứng đầu danh sách tab', () => {
    expect(totals.heldCount).toBe(1);
    expect(totals.setsWithResults).toBe(1);
    expect(totals.problemsWithResults).toBe('VRPTW');
    expect(module.problems.find((p) => p.id === 'vrptw')!.sets[0].id).toBe('XTW');
    expect(module.problems.find((p) => p.id === 'cvrp')!.sets.map((s) => s.id)).toEqual(['X', 'XL', 'Golden', 'Li']);
  });
  it("cấu hình sets 'auto' hiển thị mọi bộ có trong dữ liệu, bộ có kết quả đứng đầu", () => {
    const r = build(history, { config: { ...modules.vrp, sets: { cvrp: 'auto', vrptw: 'auto' } } });
    const cv = r.module.problems.find((p) => p.id === 'cvrp')!.sets.map((s) => s.id);
    expect(cv).toContain('A');
    expect(cv.slice(0, 2)).toEqual(['X', 'XL']);
    expect(r.module.problems.find((p) => p.id === 'vrptw')!.sets[0].id).toBe('XTW');
  });
  it('chưa có dữ liệu lịch sử: hasData=false, updatedAt=null, lưới vẫn đủ', () => {
    const r = build(new Map());
    expect(r.module.hasData).toBe(false);
    expect(r.module.updatedAt).toBeNull();
    expect(r.module.problems[0].sets[0].instances).toHaveLength(100);
    expect(r.totals.heldCount).toBe(0);
  });
  it('không có instances.json: module rỗng, không crash', () => {
    expect(buildVrp({ instances: null, history: new Map(), isMine, countTies: false, config: modules.vrp }).module.problems).toEqual([]);
  });
  it('updatedAt: lấy mới nhất, hoặc ghi đè bằng env', () => {
    expect(module.updatedAt).toBe('2026-12-17T07:00:00.000Z');
    expect(build(history, { updatedAtOverride: '2027-01-01T00:00:00.000Z' }).module.updatedAt).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('helpers', () => {
  it('parse n, k từ tên', () => {
    expect(parseNameParams('X-n157-k13')).toEqual({ n: 157, k: 13 });
    expect(parseNameParams('XTW-n655')).toEqual({ n: 655, k: null });
    expect(parseNameParams('Brussels1')).toEqual({ n: null, k: null });
  });
  it('số cột', () => {
    expect(gridCols(100)).toBe(10);
    expect(gridCols(150)).toBe(10);
    expect(gridCols(20)).toBe(5);
    expect(gridCols(12)).toBe(4);
    expect(gridCols(1)).toBe(1);
  });
  it('wide-screen columns: fill the box width, balanced rows', () => {
    expect(gridColsWide(100)).toBe(20); // 20 x 5
    expect(gridColsWide(300)).toBe(20); // 20 x 15
    expect(gridColsWide(56)).toBe(19); // 19 x 3 (not 11 x 6: no big empty area on the right)
    expect(gridColsWide(10)).toBe(10); // 10 x 1
    expect(gridColsWide(53)).toBe(18); // 18 x 3
    expect(gridColsWide(1)).toBe(1);
    for (const n of [1, 10, 20, 21, 53, 56, 99, 100, 101, 300]) expect(gridColsWide(n)).toBeLessThanOrEqual(20);
  });
  it('mặc định: held đầu, rồi lost đầu, rồi ô đầu', () => {
    expect(defaultIndex(['none', 'lost', 'held', 'held'])).toBe(2);
    expect(defaultIndex(['none', 'lost', 'none'])).toBe(1);
    expect(defaultIndex(['none', 'none'])).toBe(0);
  });
  it('thứ tự tab: có kết quả trước (nhiều held trước), rồi theo cấu hình', () => {
    const s = (id: string, held: number, ever: number) => ({ id, held, ever, contributions: ever });
    const out = orderSets([s('X', 0, 0), s('XL', 0, 0), s('Golden', 2, 3), s('Li', 5, 5)], ['X', 'XL', 'Golden', 'Li']);
    expect(out.map((o) => o.id)).toEqual(['Li', 'Golden', 'X', 'XL']);
  });
});

describe('định dạng', () => {
  it('giá trị: CVRP "16,876", VRPTW "29 veh · 38,151"', () => {
    expect(formatValue([16876], 'single')).toBe('16,876');
    expect(formatValue([29, 38151], 'vehicles-distance')).toBe('29 veh · 38,151');
    expect(formatValue([1234.5], 'single')).toBe('1,234.5');
    expect(formatValue(null, 'single')).toBe('—');
  });
  it('ngày', () => {
    expect(formatDate('2026-12-17T07:10:02')).toBe('2026-12-17');
    expect(formatInstant('2026-12-17T07:10:00.000Z')).toBe('2026-12-17 14:10 UTC+7');
  });
  it('rút gọn reportedBy, bỏ nhãn User:', () => {
    expect(shorten('User: ' + 'a'.repeat(60), 40)).toHaveLength(40);
    expect(shorten('User: Bob')).toBe('Bob');
  });
  it('panel chi tiết: escape HTML, người giữ chỉ hiện khi lost, link solution', () => {
    const { module } = build();
    const t = module.problems.find((p) => p.id === 'vrptw')!.sets.find((s) => s.id === 'XTW')!;
    const held = t.instances[t.defaultIndex];
    const html = renderDetailHtml(held, t, 'vehicles-distance');
    expect(html).toContain('29 veh · 38,151');
    expect(html).toContain('Holding BKS');
    expect(html).toContain('<dt>BKS holder</dt><dd>—</dd>'); // row always present, empty unless lost
    expect(html).toContain('/cvrplib/en/download/bound/4155');
    const lost = { ...held, status: 'lost' as const, bks: { value: [28, 1], holder: 'User: <script>alert(1)</script> Lab', timestamp: 'x' } };
    const h2 = renderDetailHtml(lost, t, 'vehicles-distance');
    expect(h2).toContain('BKS holder');
    expect(h2).toContain('title="User: &lt;script&gt;');
    expect(h2).not.toContain('<script>');
    expect(escapeHtml('<a "b">&')).toBe('&lt;a &quot;b&quot;&gt;&amp;');
    const noHist = renderDetailHtml({ ...held, hasHistory: false, status: 'none' }, t, 'vehicles-distance');
    expect(noHist).toContain('History could not be loaded');
  });
});

describe('formatEventTime', () => {
  it('đổi giờ CVRPLIB (UTC) sang giờ Việt Nam, qua cả ngày', () => {
    expect(formatEventTime('2026-12-21T04:05:14')).toBe('2026-12-21 11:05:14 UTC+7');
    expect(formatEventTime('2026-12-20T17:00:00')).toBe('2026-12-21 00:00:00 UTC+7');
  });
});

describe('computeEvents', () => {
  let id = 0;
  const row = (day: number, v: number, who: string): BoundRow => ({
    boundId: ++id, value: [v], statuses: [], isBks: false, reportedBy: `User: ${who}`, reporterKind: 'user', reporterName: who,
    comment: '', timestamp: `2026-01-${String(day).padStart(2, '0')}T00:00:00`,
  });
  it('gained khi mình thành người giữ; lost khi bị vượt; improved khi mình tự cải thiện', () => {
    const rows = [
      row(1, 100, 'A'), row(2, 90, 'Tuan Le (Optima Lab)'), row(3, 85, 'Tuan Le (Optima Lab)'), row(4, 80, 'B'), row(5, 80, 'Tuan Le (Optima Lab)'), row(6, 70, 'Tuan Le (Optima Lab)'),
    ];
    const ev = computeEvents(rows, isMine);
    expect(ev.map((e) => [e.type, e.value[0]])).toEqual([['gained', 90], ['improved', 85], ['lost', 80], ['gained', 70]]);
    expect(ev[2].by).toContain('B');
  });
  it('không có sự kiện nếu không liên quan tới mình', () => {
    expect(computeEvents([row(1, 100, 'A'), row(2, 90, 'B')], isMine)).toEqual([]);
  });
});
