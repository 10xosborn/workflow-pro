import { formatGhanaDay } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';

import { Block } from '@/components/Block';
import { Detail } from '@/components/Detail';
import { PayRate } from '@/components/PayRate';
import { workingDaysLine } from '@/lib/working-days';

import { ghanaNoon, type WorkTerms } from './my-work';

export type TermsBlockProps = {
  terms: WorkTerms;
  /** The confirm screen names the project and the trade; the contract screen has them in its title. */
  withProject?: boolean;
};

/**
 * The terms the admin recorded, as the worker checks them: the project, its area, the work, the
 * pay (set as money), the days, the hours and the first day.
 */
export function TermsBlock({ terms, withProject = false }: TermsBlockProps) {
  const { t } = useTranslation();
  const rows = [
    withProject ? { key: 'project', label: t('work.terms.project'), value: terms.projectName } : null,
    terms.area ? { key: 'area', label: t('work.terms.area'), value: t('project.form.areaChosen', terms.area) } : null,
    withProject ? { key: 'trade', label: t('work.terms.trade'), value: t(`trade.${terms.trade}`) } : null,
    { key: 'pay', label: t('work.terms.pay'), pay: terms.pay },
    { key: 'days', label: t('work.terms.days'), value: workingDaysLine(t, terms.days) },
    { key: 'hours', label: t('work.terms.hours'), value: t('project.setup.hoursValue', { start: terms.start, end: terms.end }) },
    terms.startDate ? { key: 'starts', label: t('work.terms.starts'), value: formatGhanaDay(new Date(ghanaNoon(terms.startDate))) } : null,
  ].filter((row) => row !== null);

  return (
    <Block>
      {rows.map((row, index) => (
        <Detail key={row.key} label={row.label} value={row.value} separated={index > 0} testID={`terms-${row.key}`}>
          {row.pay ? <PayRate pay={row.pay} /> : undefined}
        </Detail>
      ))}
    </Block>
  );
}
