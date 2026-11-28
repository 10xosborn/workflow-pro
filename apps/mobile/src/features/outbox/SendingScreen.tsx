import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { SendingRow } from './sending';

export type SendingView = { status: 'loading' } | { status: 'ready'; waiting: SendingRow[]; notAccepted: SendingRow[] };

export type SendingScreenProps = {
  view: SendingView;
  offline?: boolean;
  onBack: () => void;
  onSendAgain?: (id: string) => void;
  onDismiss?: (id: string) => void;
};

const kindKey = { check_in: 'sending.checkIn', check_out: 'sending.checkOut', photo: 'sending.photo' } as const;

/**
 * What's on the phone still to send, and what wasn't accepted (PLAN.md sections 12 and 14; ENG-15;
 * DS-11). A refused or 14-day-old capture says why and stays, with its file, until the worker sends
 * it again or dismisses it; dismissing asks first, since nothing brings it back.
 */
export function SendingScreen({ view, offline = false, onBack, onSendAgain, onDismiss }: SendingScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const what = (row: SendingRow) => t('sending.row', { what: t(kindKey[row.kind]), day: formatGhanaDay(new Date(row.at)), time: formatGhanaTime(new Date(row.at)) });
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('sending.title')} back={{ label: t('nav.back'), onPress: onBack }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('sending.offline')} /> : null}
          {view.status === 'loading' ? (
            <RowSkeleton rows={2} accessibilityLabel={t('sending.loading')} />
          ) : view.waiting.length === 0 && view.notAccepted.length === 0 ? (
            <EmptyState message={t('sending.empty')} />
          ) : (
            <>
              {view.notAccepted.length > 0 ? (
                <Section title={t('sending.notAccepted')}>
                  <View style={styles.list}>
                    {view.notAccepted.map((row) => (
                      <NotAcceptedRow key={row.id} row={row} title={what(row)} onSendAgain={onSendAgain} onDismiss={onDismiss} />
                    ))}
                  </View>
                </Section>
              ) : null}
              {view.waiting.length > 0 ? (
                <Section title={t('sending.waiting', { count: view.waiting.length })}>
                  <Block>
                    <View style={styles.list}>
                      {view.waiting.map((row) => (
                        <Text key={row.id} variant="body">
                          {what(row)}
                        </Text>
                      ))}
                    </View>
                  </Block>
                </Section>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {/* Every screen carries the slab with its one fact; a pushed screen carries it without tabs (DESIGN.md, Layout). */}
      <Slab
        fact={
          view.status === 'loading'
            ? undefined
            : view.notAccepted.length > 0
              ? t('sending.slab.notAccepted', { count: view.notAccepted.length })
              : view.waiting.length > 0
                ? t('sending.slab.waiting', { count: view.waiting.length })
                : t('sending.slab.nothing')
        }
      />
    </View>
  );
}

type NotAcceptedRowProps = Pick<SendingScreenProps, 'onSendAgain' | 'onDismiss'> & { row: SendingRow; title: string };

function NotAcceptedRow({ row, title, onSendAgain, onDismiss }: NotAcceptedRowProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const why =
    row.why?.kind === 'refused'
      ? t('sending.refused', { reason: t(row.why.reason) })
      : row.why?.kind === 'expired'
        ? t('sending.expired')
        : row.why?.kind === 'file_missing'
          ? t('sending.fileMissing')
          : t('sending.needs');
  return (
    <Block>
      <View style={styles.row}>
        <Text variant="body-strong">{title}</Text>
        <FormError message={why} />
        {asking ? (
          <View style={styles.row}>
            <Text variant="body">{t('sending.dismissAsk')}</Text>
            <View style={styles.actions}>
              <Button kind="destructive" size="small" label={t('sending.dismiss')} onPress={() => onDismiss?.(row.id)} />
            </View>
            <TextLink label={t('sending.keep')} onPress={() => setAsking(false)} />
          </View>
        ) : (
          <View style={styles.actions}>
            {onSendAgain ? <Button size="small" label={t('sending.sendAgain')} onPress={() => onSendAgain(row.id)} /> : null}
            {onDismiss ? <Button size="small" label={t('sending.dismiss')} onPress={() => setAsking(true)} /> : null}
          </View>
        )}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl + spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
  list: { gap: spacing.md },
  row: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
