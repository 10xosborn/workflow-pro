import { z } from 'zod';

export const pesewasSchema = z.int().nonnegative();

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
