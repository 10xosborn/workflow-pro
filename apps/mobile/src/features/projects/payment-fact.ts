import { formatGhs } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';

/**
 * What has been paid outside the app against what was agreed, in the plan's words (section 14,
 * Pilot pay): "Nothing recorded yet", "Recorded GHS 3,000 of GHS 6,000, confirmed GHS 3,000" or
 * "Paid in full outside the app". Amounts inside a sentence stay in the words face.
 */
export function paymentFact(t: TFunction, payment: { agreed: number; recorded: number; confirmed: number }): string {
  if (payment.recorded === 0) return t('project.payments.nothing');
  if (payment.recorded >= payment.agreed && payment.confirmed >= payment.agreed) return t('project.payments.full');
  return t('project.payments.partial', {
    recorded: formatGhs(payment.recorded),
    agreed: formatGhs(payment.agreed),
    confirmed: formatGhs(payment.confirmed),
  });
}
