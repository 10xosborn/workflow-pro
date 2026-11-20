import { describe, expect, it } from '@jest/globals';

import { formatGhs, parseCedis, pesewasSchema } from './money.ts';

describe('formatGhs', () => {
  it('writes whole cedis without decimals', () => {
    expect(formatGhs(420_000)).toBe('GHS 4,200');
    expect(formatGhs(0)).toBe('GHS 0');
  });

  it('writes pesewas as two decimals', () => {
    expect(formatGhs(441_050)).toBe('GHS 4,410.50');
    expect(formatGhs(5)).toBe('GHS 0.05');
  });

  it('groups thousands', () => {
    expect(formatGhs(123_456_789)).toBe('GHS 1,234,567.89');
  });

  it('refuses fractions, negatives and unsafe integers', () => {
    expect(() => formatGhs(1.5)).toThrow(RangeError);
    expect(() => formatGhs(-100)).toThrow(RangeError);
    expect(() => formatGhs(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});

describe('pesewasSchema', () => {
  it('accepts whole, non-negative amounts', () => {
    expect(pesewasSchema.safeParse(0).success).toBe(true);
    expect(pesewasSchema.safeParse(594_000).success).toBe(true);
  });

  it('refuses fractions and negatives', () => {
    expect(pesewasSchema.safeParse(1.5).success).toBe(false);
    expect(pesewasSchema.safeParse(-1).success).toBe(false);
  });
});

describe('parseCedis', () => {
  it('reads cedis, with or without pesewas, as whole pesewas', () => {
    expect(parseCedis('450')).toBe(45000);
    expect(parseCedis(' 70 ')).toBe(7000);
    expect(parseCedis('450.5')).toBe(45050);
    expect(parseCedis('450.50')).toBe(45050);
    expect(parseCedis('GHS 1,200')).toBe(120000);
    expect(parseCedis('0')).toBe(0);
  });

  it('refuses anything that is not an amount', () => {
    for (const input of ['', 'GHS', '-70', '+70', '70.505', '70,5.0.1', 'seventy', '1e3', '70 cedis']) {
      expect(parseCedis(input)).toBeNull();
    }
  });

  it('reads a comma only as a thousands separator, never as a decimal point', () => {
    expect(parseCedis('1,200.50')).toBe(120050);
    expect(parseCedis('12,500')).toBe(1250000);
    expect(parseCedis('1,000,000')).toBe(100000000);
    // "70,50" meant GHS 70.50 to whoever typed it: refused, not recorded as GHS 7,050.
    for (const input of ['70,50', '450,00', '1,20', '1,2,0,0', ',500', '1200,']) {
      expect(parseCedis(input)).toBeNull();
    }
  });
});
