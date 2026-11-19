import { z } from 'zod';

export const pesewasSchema = z.int().nonnegative();

/**
 * An amount typed in cedis ("450", "450.50", "GHS 1,200") as whole pesewas, or null when it isn't
 * one: digits with at most two decimal places, no sign. Zero comes back as 0; a caller that needs
 * a positive amount says so.
 */
export function parseCedis(input: string): number | null {
  const compact = input.trim().replace(/^GHS\s*/i, '').replace(/,/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(compact);
  if (!match) return null;
  const pesewas = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(pesewas) ? pesewas : null;
}

export function formatGhs(pesewas: number): string {
  if (!Number.isSafeInteger(pesewas) || pesewas < 0) {
    throw new RangeError('formatGhs expects a whole, non-negative number of pesewas');
  }
  const cedis = Math.floor(pesewas / 100);
  const remainder = pesewas % 100;
  const grouped = String(cedis).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return remainder === 0
    ? `GHS ${grouped}`
    : `GHS ${grouped}.${String(remainder).padStart(2, '0')}`;
}
