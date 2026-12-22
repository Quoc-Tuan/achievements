import { describe, expect, it } from 'vitest';
import { fmtDelta, fmtValue, formatAlert } from '../src/lib/bks-alert';
import type { Change } from '../src/lib/report';

const base: Change = {
  kind: 'lost', problem: 'vrptw', set: 'XTW', instance: 'XTW-n1001', boundsId: 835,
  beforeState: 'held', afterState: 'lost', beforeContributions: 1, afterContributions: 1,
  myBest: [36, 78657], bks: { value: [35, 80152], by: 'User: Inyoung Kim (RealtimeVisual) Reported by Inyoung Kim (x) by our own' },
};
const cvrp: Change = { ...base, problem: 'cvrp', set: 'X', instance: 'X-n749-k98', boundsId: 158, myBest: [77237], bks: { value: [77230], by: 'User: Wen Wang (HoHai University)' } };

describe('định dạng giá trị và chênh', () => {
  it('giá trị dùng dấu phẩy ngăn nghìn', () => {
    expect(fmtValue([77237])).toBe('77,237');
    expect(fmtValue([36, 78657])).toBe('36 xe · 78,657');
  });
  it('CVRP: chênh âm = người kia tốt hơn', () => expect(fmtDelta([77237], [77230])).toBe('−7 (−0.01%)'));
  it('VRPTW cùng số xe', () => expect(fmtDelta([19, 47090], [19, 47051])).toBe('−39 (−0.08%)'));
  it('VRPTW khác số xe: tách số xe và chi phí', () => expect(fmtDelta([36, 78657], [35, 80152])).toBe('−1 xe, +1,495 chi phí (+1.90%)'));
});

describe('formatAlert', () => {
  it('không có instance bị vượt thì không gửi', () => {
    expect(formatAlert([])).toBeNull();
    expect(formatAlert([{ ...base, kind: 'gained' }, { ...base, kind: 'contributions' }])).toBeNull();
  });
  it('một instance: 4 dòng đủ BKS cũ, BKS mới, chênh; bỏ "Reported by"', () => {
    expect(formatAlert([base, { ...base, kind: 'gained', instance: 'X-n1' }])!.split('\n')).toEqual([
      '⚠️ <b>XTW-n1001</b> bị vượt · <a href="https://galgos.inf.puc-rio.br/cvrplib/en/bounds/835">lịch sử</a>',
      'Của bạn: 36 xe · 78,657',
      'BKS mới: <b>35 xe · 80,152</b> (Inyoung Kim (RealtimeVisual))',
      'Chênh: −1 xe, +1,495 chi phí (+1.90%)',
    ]);
  });
  it('nhiều instance: gộp "Của bạn → BKS mới" trên một dòng', () => {
    const m = formatAlert([base, cvrp])!;
    expect(m).toContain('<b>2 BKS của bạn bị vượt</b>');
    expect(m).toContain('Của bạn: 77,237 → BKS mới: <b>77,230</b> (Wen Wang (HoHai University))');
    expect(m).toContain('Chênh: −7 (−0.01%)');
  });
  it('quá nhiều instance thì cắt bớt', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...cvrp, instance: `X-n${i}` }));
    expect(formatAlert(many)).toContain('… và 5 instance khác');
  });
  it('escape ký tự HTML', () => {
    const m = formatAlert([{ ...base, bks: { value: [35, 80152], by: 'User: A <b>&</b> Lab' } }])!;
    expect(m).toContain('A &lt;b&gt;&amp;&lt;/b&gt; Lab');
  });
});
