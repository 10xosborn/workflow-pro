import { historyMax, otherTradesMax, workerLanguages, type HistoryField, type HistoryInput, type HistoryProblem, type WorkerLanguage } from '@workflow-pro/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { Section } from '@/components/Section';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { ProfileStepFrame } from './ProfileStepFrame';
import { choosePrimary, skillsFor, toggleOther, type HistoryEntry, type SkillRef, type TradeProblems, type TradeRef, type TradeValues } from './worker-profile';

export type HistoryDraft = HistoryInput & { problems: Partial<Record<HistoryField, HistoryProblem>>; adding: boolean; error?: string };
export type CustomDraft = { tradeId: string; name: string; adding: boolean; error?: string };

export type TradeStepView = {
  mode: 'build' | 'edit';
  values: TradeValues;
  problems: TradeProblems;
  trades: TradeRef[];
  skills: SkillRef[];
  /** A skill of the worker's own, being named for one of their trades. */
  custom: CustomDraft | null;
  history: HistoryEntry[];
  historyDraft: HistoryDraft | null;
  removingHistoryId: string | null;
  saving: boolean;
  error?: string;
};

export type TradeStepScreenProps = {
  view: TradeStepView;
  offline: boolean;
  onChange: (values: TradeValues) => void;
  onCustomOpen: (tradeId: string) => void;
  onCustomName: (name: string) => void;
  onAddCustom: () => void;
  onHistoryOpen: () => void;
  onHistoryChange: (input: HistoryInput) => void;
  onAddHistory: () => void;
  onHistoryCancel: () => void;
  onRemoveHistory: (id: string) => void;
  onSave: () => void;
  back: { label: string; onPress: () => void };
};

/**
 * Step 2, Trade and skills (slice 1.2, step 4): the main trade and up to two more, each trade's
 * skills plus the worker's own (waiting for review until the admin checks them, 1.11), years of
 * experience, languages, and an optional work history, saved a job at a time.
 */
export function TradeStepScreen({
  view,
  offline,
  onChange,
  onCustomOpen,
  onCustomName,
  onAddCustom,
  onHistoryOpen,
  onHistoryChange,
  onAddHistory,
  onHistoryCancel,
  onRemoveHistory,
  onSave,
  back,
}: TradeStepScreenProps) {
  const { t } = useTranslation();
  const { values, problems } = view;
  // The job whose removal is being asked about, if any.
  const [confirming, setConfirming] = useState<string | null>(null);
  const tradeName = (id: string) => {
    const trade = view.trades.find((candidate) => candidate.id === id);
    return trade ? t(trade.nameKey as 'trade.mason') : '';
  };
  const skillName = (skill: SkillRef) => (skill.nameKey ? t(skill.nameKey as 'skill.mason.blockLaying') : (skill.customName ?? ''));
  // Whole sentences for one, two or more skills, as the meter does, never pieces joined with commas
  // (DESIGN.md, Copy Voice; /design-review, FINDING-006).
  const waitingLine = (names: string[]) =>
    names.length === 1
      ? t('profile.trade.waitingOne', { first: names[0] })
      : names.length === 2
        ? t('profile.trade.waitingTwo', { first: names[0], second: names[1] })
        : t('profile.trade.waitingMore', { first: names[0], second: names[1], count: names.length - 2 });
  const chosen = [values.primary, ...values.others].filter((id): id is string => id !== null);
  const shown = skillsFor(values, view.skills);
  const toggleSkill = (id: string) =>
    onChange({ ...values, skills: values.skills.includes(id) ? values.skills.filter((skill) => skill !== id) : [...values.skills, id] });
  const toggleLanguage = (language: WorkerLanguage) =>
    onChange({
      ...values,
      languages: values.languages.includes(language) ? values.languages.filter((l) => l !== language) : [...values.languages, language],
    });
  const draft = view.historyDraft;
  const historyLine = (field: HistoryField) => {
    const problem = draft?.problems[field];
    if (!problem) return undefined;
    if (problem === 'required') return t(`profile.history.problem.${field === 'town' ? 'role' : field}Required`);
    return problem === 'tooLong' ? t('profile.history.problem.tooLong') : field === 'years' ? t('profile.history.problem.years') : t('profile.history.problem.characters');
  };

  return (
    <ProfileStepFrame
      step="trade"
      mode={view.mode}
      offline={offline}
      action={{ label: t(view.mode === 'build' ? 'profile.build.saveAndGoOn' : 'profile.build.save'), onPress: onSave, loading: view.saving }}
      back={back}
      testID="profile-trade"
    >
      <Section title={t('profile.trade.mainHeading')}>
        <Block>
          <View style={styles.chips}>
            {view.trades.map((trade) => (
              <Chip
                key={trade.id}
                label={t(trade.nameKey as 'trade.mason')}
                selected={values.primary === trade.id}
                onPress={() => onChange(choosePrimary(values, trade.id))}
                testID={`profile-main-${trade.slug}`}
              />
            ))}
          </View>
          {problems.primary ? <FormError message={t('profile.trade.problem.primary')} /> : null}
        </Block>
      </Section>

      {/* Other trades wait for the main one, so the two lists never show the same eleven chips. */}
      {values.primary !== null ? (
        <Section title={t('profile.trade.otherHeading', { max: otherTradesMax })}>
          <Block>
            <View style={styles.chips}>
              {view.trades
                .filter((trade) => trade.id !== values.primary)
                .map((trade) => {
                  const on = values.others.includes(trade.id);
                  return (
                    <Chip
                      key={trade.id}
                      label={t(trade.nameKey as 'trade.mason')}
                      selected={on}
                      disabled={!on && values.others.length >= otherTradesMax}
                      onPress={() => onChange(toggleOther(values, trade.id, view.skills))}
                      testID={`profile-other-${trade.slug}`}
                    />
                  );
                })}
            </View>
          </Block>
        </Section>
      ) : null}

      {chosen.map((tradeId) => {
        const skills = shown.filter((skill) => skill.tradeId === tradeId);
        const waiting = skills.filter((skill) => skill.waiting && values.skills.includes(skill.id));
        const naming = view.custom?.tradeId === tradeId ? view.custom : null;
        return (
          <Section key={tradeId} title={t('profile.trade.skillsHeading', { trade: tradeName(tradeId) })}>
            <Block>
              <View style={styles.chips}>
                {skills.map((skill) => (
                  <Chip
                    key={skill.id}
                    label={skillName(skill)}
                    selected={values.skills.includes(skill.id)}
                    onPress={() => toggleSkill(skill.id)}
                    testID={`profile-skill-${skill.id}`}
                  />
                ))}
              </View>
              {waiting.length > 0 ? (
                <View style={styles.waiting}>
                  <StatusPill tone="in-review" icon="hourglass" label={t('profile.trade.waiting')} />
                  <Text variant="body" color="ink-secondary">
                    {waitingLine(waiting.map((skill) => skill.customName ?? ''))}
                  </Text>
                </View>
              ) : null}
              {naming ? (
                <View style={styles.custom}>
                  <Input label={t('profile.trade.customName')} value={naming.name} onChangeText={onCustomName} error={naming.error} autoFocus testID="profile-custom-name" />
                  <Button kind="secondary" size="small" label={t('profile.trade.customAdd')} onPress={onAddCustom} loading={naming.adding} testID="profile-custom-add" />
                </View>
              ) : (
                <TextLink label={t('profile.trade.customOpen')} onPress={() => onCustomOpen(tradeId)} testID={`profile-custom-open-${tradeId}`} />
              )}
            </Block>
          </Section>
        );
      })}

      <Section title={t('profile.trade.experienceHeading')}>
        <Block>
          <Input
            label={t('profile.trade.years')}
            value={values.years}
            onChangeText={(years) => onChange({ ...values, years })}
            error={problems.years ? t('profile.trade.problem.years') : undefined}
            keyboardType="number-pad"
            testID="profile-years"
          />
        </Block>
      </Section>

      <Section title={t('profile.trade.languagesHeading')}>
        <Block>
          <View style={styles.chips}>
            {workerLanguages.map((language) => (
              <Chip
                key={language}
                label={t(`profile.language.${language}`)}
                selected={values.languages.includes(language)}
                onPress={() => toggleLanguage(language)}
                testID={`profile-language-${language}`}
              />
            ))}
          </View>
        </Block>
      </Section>

      <Section title={t('profile.history.heading')}>
        <Block>
          {view.history.length === 0 && !draft ? (
            <Text variant="body" color="ink-secondary">
              {t('profile.history.none')}
            </Text>
          ) : null}
          {view.history.map((entry, index) => (
            <View key={entry.id} style={[styles.jobRow, index > 0 && styles.separated]} testID={`profile-job-${entry.id}`}>
              <View style={styles.job}>
                <View style={styles.grow}>
                  <Text variant="body-strong">{t('profile.history.line', { role: entry.role, company: entry.company })}</Text>
                  <Text variant="caption" color="ink-secondary">
                    {entry.town ? t('profile.history.yearsIn', { count: entry.years, town: entry.town }) : t('profile.history.years', { count: entry.years })}
                  </Text>
                </View>
                {confirming === entry.id ? null : (
                  <Button kind="secondary" size="small" label={t('profile.history.remove')} accessibilityLabel={t('profile.history.removeNamed', { job: t('profile.history.line', { role: entry.role, company: entry.company }) })} onPress={() => setConfirming(entry.id)} testID={`profile-job-remove-${entry.id}`} />
                )}
              </View>
              {/* A job the worker typed isn't gone on one tap: removing it asks once (/design-review, FINDING-004). */}
              {confirming === entry.id ? (
                <View style={styles.confirm}>
                  <Text variant="body">{t('profile.history.removeAsk')}</Text>
                  <View style={styles.buttons}>
                    <Button
                      kind="destructive"
                      size="small"
                      label={t('profile.history.remove')}
                      accessibilityLabel={t('profile.history.removeNamed', { job: t('profile.history.line', { role: entry.role, company: entry.company }) })}
                      onPress={() => onRemoveHistory(entry.id)}
                      loading={view.removingHistoryId === entry.id}
                      testID={`profile-job-remove-yes-${entry.id}`}
                    />
                    <TextLink label={t('profile.history.keep')} onPress={() => setConfirming(null)} testID={`profile-job-keep-${entry.id}`} />
                  </View>
                </View>
              ) : null}
            </View>
          ))}
          {draft ? (
            <View style={styles.draft}>
              <Input label={t('profile.history.role')} value={draft.role} onChangeText={(role) => onHistoryChange({ ...draft, role })} error={historyLine('role')} testID="profile-job-role" />
              <Input
                label={t('profile.history.company')}
                value={draft.company}
                onChangeText={(company) => onHistoryChange({ ...draft, company })}
                error={historyLine('company')}
                testID="profile-job-company"
              />
              <Input
                label={t('profile.history.yearsLabel')}
                value={draft.years}
                onChangeText={(years) => onHistoryChange({ ...draft, years })}
                error={historyLine('years')}
                keyboardType="number-pad"
                testID="profile-job-years"
              />
              <Input label={t('profile.history.town')} value={draft.town} onChangeText={(town) => onHistoryChange({ ...draft, town })} error={historyLine('town')} testID="profile-job-town" />
              {draft.error ? <FormError message={draft.error} /> : null}
              <View style={styles.buttons}>
                <Button kind="secondary" size="small" label={t('profile.history.add')} onPress={onAddHistory} loading={draft.adding} testID="profile-job-add" />
                <TextLink label={t('profile.history.cancel')} onPress={onHistoryCancel} testID="profile-job-cancel" />
              </View>
            </View>
          ) : view.history.length < historyMax ? (
            <TextLink label={t('profile.history.open')} onPress={onHistoryOpen} testID="profile-job-open" />
          ) : (
            <Text variant="body" color="ink-secondary">
              {t('profile.history.full', { max: historyMax })}
            </Text>
          )}
        </Block>
      </Section>

      {view.error ? <FormError message={view.error} testID="profile-trade-error" /> : null}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  waiting: { gap: spacing.xs, paddingTop: spacing.md },
  custom: { gap: spacing.sm, paddingTop: spacing.md },
  jobRow: { paddingVertical: spacing.sm, gap: spacing.sm },
  job: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  confirm: { gap: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1 },
  draft: { gap: spacing.md, paddingTop: spacing.md },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
});
