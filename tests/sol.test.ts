import { describe, expect, it } from 'vitest';
import { expectedCustomers, matchInstance, parseSol, solValue, validateSol } from '../src/lib/sol';

const text = 'Route #1: 3 1\nRoute #2: 2\nCost 123.5\n';

describe('parseSol', () => {
  it('đọc route và cost', () => expect(parseSol(text)).toEqual({ routes: [[3, 1], [2]], cost: 123.5 }));
  it('chịu được CRLF, khoảng trắng thừa', () => expect(parseSol('Route #1:  1   2 \r\nCost 10\r\n')).toEqual({ routes: [[1, 2]], cost: 10 }));
  it('thiếu Cost thì cost = null', () => expect(parseSol('Route #1: 1').cost).toBeNull());
});

describe('matchInstance', () => {
  const names = ['X-n101-k25', 'X-n1001-k43', 'XTW-n101', 'XTW-n1001', 'R1_8_1', 'R1_8_10'];
  it('khớp tên nằm trong tên file', () => expect(matchInstance('best_XTW-n1001_v3.sol', names)).toBe('XTW-n1001'));
  it('không nhầm tiền tố: n101 không khớp n1001', () => {
    expect(matchInstance('XTW-n1001.sol', ['XTW-n101'])).toBeNull();
    expect(matchInstance('X-n101-k25.sol', names)).toBe('X-n101-k25');
  });
  it('R1_8_1 không nhầm với R1_8_10', () => expect(matchInstance('R1_8_10.sol', names)).toBe('R1_8_10'));
  it('không có tên thì null', () => expect(matchInstance('foo.sol', names)).toBeNull());
});

describe('expectedCustomers', () => {
  it('X/XTW: n gồm kho', () => { expect(expectedCustomers('XTW-n766')).toBe(765); expect(expectedCustomers('X-n101-k25')).toBe(100); });
  it('Homberger: số trăm', () => { expect(expectedCustomers('R1_8_9')).toBe(800); expect(expectedCustomers('RC2_10_3')).toBe(1000); });
  it('tên khác thì không biết', () => expect(expectedCustomers('Antwerp1')).toBeNull());
});

describe('validateSol', () => {
  it('hợp lệ', () => expect(validateSol(parseSol(text), 3)).toEqual([]));
  it('thiếu khách', () => expect(validateSol(parseSol('Route #1: 1 2\nCost 5'), 3).join()).toContain('not visited: 3'));
  it('khách lặp', () => expect(validateSol(parseSol('Route #1: 1 2\nRoute #2: 2 3\nCost 5'), 3).join()).toContain('more than once: 2'));
  it('id lạ và kho (0)', () => {
    expect(validateSol(parseSol('Route #1: 0 1 2 3\nCost 5'), 3).join()).toContain('invalid customer id');
    expect(validateSol(parseSol('Route #1: 1 2 3 9\nCost 5'), 3).join()).toContain('unknown customer ids: 9');
  });
  it('thiếu Cost', () => expect(validateSol(parseSol('Route #1: 1 2 3'), 3)).toContain('missing "Cost" line'));
  it('không biết số khách thì chỉ kiểm cấu trúc', () => expect(validateSol(parseSol(text), null)).toEqual([]));
});

describe('solValue', () => {
  const s = parseSol(text);
  it('theo tiêu chuẩn của bộ (số chỉ số)', () => {
    expect(solValue(s, 2)).toEqual([2, 123.5]);
    expect(solValue(s, 1)).toEqual([123.5]);
  });
});

describe('so sánh theo tiêu chuẩn bộ', () => {
  const a = parseSol('Route #1: 1 2\nRoute #2: 3\nCost 100'); // 2 route, cost 100
  const b = parseSol('Route #1: 1 2 3\nCost 150'); // 1 route, cost 150
  it('XTW (2 chỉ số): ít route hơn thắng dù cost cao hơn', () => expect(solValue(b, 2)[0]).toBeLessThan(solValue(a, 2)[0]));
  it('X/Homberger (1 chỉ số): chỉ xét cost', () => expect(solValue(a, 1)[0]).toBeLessThan(solValue(b, 1)[0]));
});
