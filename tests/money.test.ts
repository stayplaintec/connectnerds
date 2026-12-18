import { describe, expect, it } from 'vitest';
import { formatUsd, parseUsdToCents, splitCommission } from '@/lib/money';

describe('money', () => {
  it('formats USD with the required suffix', () => {
    expect(formatUsd(5000)).toBe('$50 USD');
    expect(formatUsd(100000)).toBe('$1,000 USD');
    expect(formatUsd(5050)).toBe('$50.50 USD');
  });
  it('rejects non-integer cents', () => {
    expect(() => formatUsd(10.5)).toThrow(RangeError);
  });
  it('parses without floating point error', () => {
    expect(parseUsdToCents('0.29')).toBe(29);
    expect(parseUsdToCents('1,000.5')).toBe(100050);
    expect(() => parseUsdToCents('12.345')).toThrow();
    expect(() => parseUsdToCents('-5')).toThrow();
  });
  it('splits 80/20 and always sums to the total', () => {
    expect(splitCommission(10000, 2000)).toEqual({ freelancer: 8000, platform: 2000 });
    for (const total of [1, 7, 999, 12345]) {
      const s = splitCommission(total, 2000);
      expect(s.freelancer + s.platform).toBe(total);
    }
    expect(() => splitCommission(100, 10001)).toThrow();
  });
});
