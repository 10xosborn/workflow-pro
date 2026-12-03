import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Money } from '@/components/Money';
import { PlumbBob } from '@/components/PlumbBob';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { TimeStepper } from '@/components/TimeStepper';
import { sample } from '@/dev/sample-copy';
import { EmployerCardView } from '@/features/employer/EmployerCardView';
import { colors, spacing } from '@/theme/tokens';

// Every design-system component in each of its states, at /__states/components, for the owner's eye
// and for /qa and /design-review at 390 by 844.
export default function ComponentsPage() {
  const [fixed, setFixed] = useState(false);
  const [saturday, setSaturday] = useState(true);
  const [start, setStart] = useState('07:00');
  const nothing = () => {};

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Section title={sample.headings.buttons}>
          <Button kind="primary" label={sample.approveAndPay} trailing={{ pesewas: sample.amounts.receives }} onPress={nothing} />
          <Button kind="primary" label={sample.approveWork} onPress={nothing} />
          <Button kind="primary" label={sample.sending} loading onPress={nothing} />
          <Button kind="primary" label={sample.notYet} disabled onPress={nothing} />
          <Button label={sample.requestChanges} onPress={nothing} />
          <Button label={sample.requestChanges} disabled onPress={nothing} />
          <View style={styles.row}>
            <Button size="small" label={sample.reviewTimesheet} onPress={nothing} />
            <Button size="small" label={sample.sending} loading onPress={nothing} />
          </View>
          <Button kind="destructive" label={sample.endContract} onPress={nothing} />
          <TextLink label={sample.recordPayment} onPress={nothing} />
        </Section>

        <Section title={sample.headings.blocks}>
          <Block>
            <Text variant="body-strong">{sample.blockTitle}</Text>
            <Text variant="caption" color="ink-secondary">
              {sample.blockBody}
            </Text>
          </Block>
          <Block onPress={nothing} accessibilityLabel={sample.pressableBlock}>
            <Text variant="body-strong">{sample.pressableBlock}</Text>
            <Text variant="caption" color="ink-secondary">
              {sample.pressableBlockBody}
            </Text>
          </Block>
        </Section>

        <Section title={sample.headings.money}>
          <Block>
            <Text variant="caption" color="ink-secondary">
              {sample.kofiReceives}
            </Text>
            <Money size="figure" pesewas={sample.amounts.receives} />
            <View style={styles.line}>
              <Text variant="body">{sample.setAside}</Text>
              <Money pesewas={sample.amounts.setAside} />
            </View>
            <View style={styles.line}>
              <Text variant="body">{sample.kofiReceives}</Text>
              <Money pesewas={sample.amounts.withPesewas} />
            </View>
          </Block>
        </Section>

        <Section title={sample.headings.status}>
          <View style={styles.row}>
            <StatusPill tone="in-review" icon="hourglass" label={sample.inReview} />
            <StatusPill tone="paid" icon="check-circle" label={sample.paid} />
            <StatusPill tone="error" icon="warning-circle" label={sample.photoUnclear} />
            <StatusPill tone="neutral" icon="check-circle" label={sample.done} />
          </View>
        </Section>

        <Section title={sample.headings.waiting}>
          <Block>
            <View style={styles.wait}>
              <PlumbBob settled={fixed} accessibilityLabel={fixed ? sample.found : sample.finding} />
              <View style={styles.waitWords}>
                <Text variant="body-strong">{fixed ? sample.found : sample.finding}</Text>
                <Text variant="caption" color="ink-secondary">
                  {fixed ? sample.foundMore : sample.findingMore}
                </Text>
              </View>
            </View>
            <Button size="small" label={fixed ? sample.lookAgain : sample.fixArrives} onPress={() => setFixed(!fixed)} />
          </Block>
        </Section>

        <Section title={sample.headings.choices}>
          <View style={styles.row}>
            <Chip label={sample.chips.mon} accessibilityLabel={sample.chips.monday} selected onPress={nothing} />
            <Chip label={sample.chips.sat} accessibilityLabel={sample.chips.saturday} selected={saturday} onPress={() => setSaturday(!saturday)} />
            <Chip label={sample.chips.sun} accessibilityLabel={sample.chips.sunday} selected={false} disabled onPress={nothing} />
          </View>
          <TimeStepper
            label={sample.stepper.starts}
            value={start}
            onEarlier={() => setStart(start === '07:00' ? '06:30' : '07:00')}
            onLater={() => setStart(start === '07:00' ? '07:30' : '07:00')}
            earlierLabel={sample.stepper.earlier}
            laterLabel={sample.stepper.later}
          />
          <TimeStepper label={sample.stepper.starts} value="07:00" onEarlier={nothing} onLater={nothing} earlierLabel={sample.stepper.earlier} laterLabel={sample.stepper.later} disabled />
        </Section>

        <Section title={sample.headings.banner}>
          <Banner message={sample.pilotNotice} />
        </Section>

        {/* Combined slice 1: a verified company without a logo yet, and an individual not yet verified. */}
        <Section title={sample.headings.employerCards}>
          <EmployerCardView card={{ orgId: 'mensah', type: 'company', name: 'Mensah Construction Ltd', verified: true, areaLabel: 'Kasoa, Central' }} />
          <EmployerCardView card={{ orgId: 'mansa', type: 'individual', name: 'Mansa Boakye', verified: false, areaLabel: 'Tema, Greater Accra' }} />
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" color="ink-secondary">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, gap: spacing.xl },
  section: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  wait: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  waitWords: { flex: 1 },
});
