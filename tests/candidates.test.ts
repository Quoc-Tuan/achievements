import { describe, expect, it } from 'vitest';
import { candidateMessage, currentBks, resolvePending, shouldNotify, type Entry, parseDirs } from '../src/lib/candidates';
import type { BoundRow } from '../src/lib/cvrplib/types';

const row = (boundId: number, value: number[], who: string, ts = '2026-12-22T00:00:00'): BoundRow => ({
  boundId, value, statuses: [], isBks: false, reportedBy: `User: ${who}`, reporterKind: 'user', reporterName: who, comment: '', timestamp: ts,
});
const mine = (r: BoundRow) => r.reporterName === 'Tuan Le (Optima Lab)';
const entry = (over: Partial<Entry> = {}): Entry => ({ value: [35, 80140], file: 'a.sol', sentAt: '2026-12-22T00:00:00.000Z', status: 'pending', reminded: false, ...over });

describe('currentBks', () => {
  it('giá trị nhỏ nhất, hoà thì sớm hơn', () => {
    const rows = [row(1, [36, 78657], 'A'), row(2, [35, 80152], 'B'), row(3, [35, 80152], 'C', '2026-12-23T00:00:00')];
    expect(currentBks(rows)?.boundId).toBe(2);
    expect(currentBks([])).toBeNull();
  });
});

describe('shouldNotify', () => {
  it('chỉ khi tốt hơn BKS hiện tại', () => {
    expect(shouldNotify([35, 80140], [35, 80152], undefined)).toBe(true);
    expect(shouldNotify([35, 80152], [35, 80152], undefined)).toBe(false); // bằng BKS: không đủ
    expect(shouldNotify([35, 80200], [35, 80152], undefined)).toBe(false);
  });
  it('ít xe hơn thì tốt hơn dù chi phí cao hơn', () => expect(shouldNotify([34, 99999], [35, 80152], undefined)).toBe(true));
  it('chưa có BKS: luôn báo', () => expect(shouldNotify([1], null, undefined)).toBe(true));
  it('đang chờ nộp: chỉ báo lại khi tốt hơn bản đã báo', () => {
    expect(shouldNotify([35, 80140], [35, 80152], entry())).toBe(false);
    expect(shouldNotify([35, 80130], [35, 80152], entry())).toBe(true);
  });
  it('bản đã xử lý xong thì báo lại được khi lại tốt hơn BKS', () => expect(shouldNotify([35, 80100], [35, 80140], entry({ status: 'confirmed' }))).toBe(true));
});

describe('resolvePending', () => {
  const now = new Date('2026-12-22T00:30:00.000Z');
  const hour = 3_600_000;
  it('BKS = bản của mình đã nộp: xác nhận', () => expect(resolvePending(entry(), row(5, [35, 80140], 'Tuan Le (Optima Lab)'), mine, now, hour)).toBe('confirmed'));
  it('người khác đạt bằng hoặc tốt hơn: không còn cần', () => expect(resolvePending(entry(), row(5, [35, 80100], 'Meena'), mine, now, hour)).toBe('superseded'));
  it('chưa nộp, chưa tới hạn: không làm gì', () => expect(resolvePending(entry(), row(5, [35, 80152], 'Meena'), mine, now, hour)).toBeNull());
  it('quá hạn thì nhắc một lần', () => {
    const later = new Date('2026-12-22T01:30:01.000Z');
    expect(resolvePending(entry(), row(5, [35, 80152], 'Meena'), mine, later, hour)).toBe('remind');
    expect(resolvePending(entry({ reminded: true }), row(5, [35, 80152], 'Meena'), mine, later, hour)).toBeNull();
  });
});

describe('candidateMessage', () => {
  it('đủ BKS hiện tại, chênh và hướng dẫn chọn trên form', () => {
    const m = candidateMessage({ instance: 'XTW-n1001', problem: 'vrptw', set: 'XTW', value: [35, 80140], bks: row(9, [35, 80152], 'Meena Ragheb (Akribia Team)'), bksMine: false, file: 'a.sol' });
    expect(m.split('\n')).toEqual([
      '🆕 <b>XTW-n1001</b> · better than BKS, ready to submit',
      'Candidate: <b>35 veh · 80,140</b>',
      'Current BKS: 35 veh · 80,152 (Meena Ragheb (Akribia Team))',
      'Diff: −12 (−0.01%)',
      'Select: VRPTW → XTW → XTW-n1001',
      '<a href="https://galgos.inf.puc-rio.br/cvrplib/en/check/single">Open submit page</a> · file attached',
    ]);
  });
});

describe('parseDirs', () => {
  it('reads one folder per line, skipping blanks, comments and duplicates', () => {
    expect(parseDirs('/a/\n\n# note\n~/b\n/a\n', '\n', '/h')).toEqual(['/a', '/h/b']);
  });
  it('splits the env value on ":"', () => {
    expect(parseDirs('/a:/b', ':', '/h')).toEqual(['/a', '/b']);
  });
});
