import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareValues, parseBoundsHistory, parseInstanceList, parseTimestamp, parseValue } from '../src/lib/cvrplib/parse';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

describe('parseValue / compareValues', () => {
  it('parse CVRP và VRPTW, bỏ dấu ngăn nghìn', () => {
    expect(parseValue('$27{,}591$')).toEqual([27591]);
    expect(parseValue('$29 / 38{,}151$')).toEqual([29, 38151]);
    expect(parseValue('$—$')).toBeNull();
  });
  it('so sánh theo (số xe, quãng đường)', () => {
    expect(compareValues([28, 99999], [29, 1])).toBeLessThan(0);
    expect(compareValues([29, 100], [29, 200])).toBeLessThan(0);
    expect(compareValues([29, 100], [29, 100])).toBe(0);
  });
  it('timestamp', () => {
    expect(parseTimestamp('2026/12/17 07:10:02')).toBe('2026-12-17T07:10:02');
  });
});

describe('parseInstanceList', () => {
  it('CVRP: set X đủ 100 instance, đúng thứ tự, có boundsId', () => {
    const { sets } = parseInstanceList(fx('list-cvrp.html'));
    const x = sets.find((s) => s.id === 'X')!;
    expect(x.instances).toHaveLength(100);
    expect(x.instances[0]).toMatchObject({ name: 'X-n101-k25', boundsId: 158, listBks: [27591] });
    expect(x.instances[1].name).toBe('X-n106-k14');
    expect(x.instances.every((i) => Number.isInteger(i.boundsId))).toBe(true);
    expect(new Set(sets.flatMap((s) => s.instances.map((i) => i.boundsId))).size).toBe(
      sets.reduce((n, s) => n + s.instances.length, 0),
    );
  });
  it('VRPTW: có XTW-n655 với boundsId 816 và BKS 2 số', () => {
    const { sets } = parseInstanceList(fx('list-vrptw.html'));
    expect(sets.map((s) => s.id)).toEqual(['Solomon', 'Homberger', 'XTW']);
    const inst = sets.find((s) => s.id === 'XTW')!.instances.find((i) => i.name === 'XTW-n655')!;
    expect(inst).toMatchObject({ boundsId: 816, listBks: [29, 38151] });
  });
});

describe('parseBoundsHistory', () => {
  it('bounds/816: 20 dòng, dòng đầu isBks, value [29, 38151]', () => {
    const h = parseBoundsHistory(fx('bounds-816.html'), 816, 'T');
    expect(h.instance).toBe('XTW-n655');
    expect(h.rows).toHaveLength(20);
    expect(h.rows[0]).toMatchObject({ boundId: 4155, value: [29, 38151], isBks: true, timestamp: '2026-12-17T07:10:02' });
    expect(h.rows[0].reportedBy).toContain('Tuan Le (Optima Lab)');
    expect(h.rows[0].reporterKind).toBe('user');
    expect(h.rows.filter((r) => r.isBks)).toHaveLength(1);
  });
  it('bounds/158: dòng chỉ có comment, vừa BKS vừa Optimal', () => {
    const h = parseBoundsHistory(fx('bounds-158.html'), 158, 'T');
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ value: [27591], statuses: ['BKS', 'Optimal'], reporterKind: null, reporterName: null, comment: 'From literature until 2025.' });
  });
  it('bounds/300 (XL): Team', () => {
    const h = parseBoundsHistory(fx('bounds-300.html'), 300, 'T');
    expect(h.rows[0]).toMatchObject({ reporterKind: 'team', reporterName: 'AILSII+', isBks: true });
  });
  it('bounds/260 (Brussels1): nhiều dòng, 1 BKS, giá trị 1 số, User', () => {
    const h = parseBoundsHistory(fx('bounds-260.html'), 260, 'T');
    expect(h.rows.length).toBeGreaterThan(5);
    expect(h.rows[0].value).toEqual([501407]);
    expect(h.rows[0].reporterName).toBe('Mizo pl (Independent)');
  });
  it('báo lỗi khi không có hoặc có nhiều dòng BKS', () => {
    const html = fx('bounds-816.html').replace(/<span class="badge bg-primary">BKS<\/span>/, '');
    expect(() => parseBoundsHistory(html, 816, 'T')).toThrow(/BKS/);
  });
});

import { needsRefresh, sameIgnoringFetchedAt } from '../src/lib/cvrplib/refresh';

describe('needsRefresh', () => {
  const cache = parseBoundsHistory(fx('bounds-816.html'), 816, '2026-12-17T00:00:00.000Z');
  const o = { full: false, maxAgeDays: 30, now: new Date('2026-12-20T00:00:00Z') };
  const inst = { name: 'XTW-n655', boundsId: 816, listBks: [29, 38151] };
  it('không cần tải khi BKS khớp và cache mới', () => expect(needsRefresh(inst, cache, o)).toBeNull());
  it('chưa có cache', () => expect(needsRefresh(inst, null, o)).toBe('no-cache'));
  it('BKS trên trang danh sách đổi', () => expect(needsRefresh({ ...inst, listBks: [29, 38000] }, cache, o)).toBe('bks-changed'));
  it('cache quá cũ', () => expect(needsRefresh(inst, cache, { ...o, now: new Date('2027-02-01T00:00:00Z') })).toBe('stale'));
  it('--full', () => expect(needsRefresh(inst, cache, { ...o, full: true })).toBe('full'));
  it('so sánh bỏ qua fetchedAt', () => expect(sameIgnoringFetchedAt({ fetchedAt: 'a', x: 1 }, { fetchedAt: 'b', x: 1 })).toBe(true));
});

import { loadSetSelection, parseSetSelection, selectSets } from '../src/lib/cvrplib/select';

describe('chọn bộ để crawl', () => {
  const params = { sets: { cvrp: ['X', 'AGS', 'XL'], vrptw: ['Solomon', 'Homberger', 'XTW'] } };
  it('mặc định theo file params', () => {
    expect(loadSetSelection({}, params)).toEqual({ cvrp: ['X', 'AGS', 'XL'], vrptw: ['Solomon', 'Homberger', 'XTW'] });
  });
  it('env ghi đè từng bài toán, bài toán không nhắc tới giữ cấu hình file; env rỗng bị bỏ qua', () => {
    expect(loadSetSelection({ CRAWL_SETS: 'cvrp=X' }, params)).toEqual({ cvrp: ['X'], vrptw: ['Solomon', 'Homberger', 'XTW'] });
    expect(loadSetSelection({ CRAWL_SETS: 'vrptw=all' }, params).vrptw).toBe('all');
    expect(loadSetSelection({ CRAWL_SETS: '  ' }, params).cvrp).toEqual(['X', 'AGS', 'XL']);
    expect(parseSetSelection('cvrp=X, XL ; vrptw=*')).toEqual({ cvrp: ['X', 'XL'], vrptw: 'all' });
    expect(() => parseSetSelection('foo=X')).toThrow(/CRAWL_SETS/);
  });
  it('lọc trên trang danh sách thật: đúng bộ, đúng thứ tự trang, báo bộ thiếu', () => {
    const { sets } = parseInstanceList(fx('list-cvrp.html'));
    const r = selectSets(sets, ['X', 'AGS', 'XL', 'NoSuchSet']);
    expect(r.sets.map((s) => s.id)).toEqual(['X', 'AGS', 'XL']); // thứ tự theo trang, không theo cấu hình
    expect(r.sets.map((s) => s.instances.length)).toEqual([100, 10, 100]);
    expect(r.missing).toEqual(['NoSuchSet']);
    expect(selectSets(sets, 'all').sets).toHaveLength(sets.length);
    const tw = selectSets(parseInstanceList(fx('list-vrptw.html')).sets, params.sets.vrptw);
    expect(tw.sets.map((s) => s.id)).toEqual(['Solomon', 'Homberger', 'XTW']);
  });
});
