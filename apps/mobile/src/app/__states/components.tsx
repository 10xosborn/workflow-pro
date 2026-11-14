import { Redirect } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Money } from '@/components/Money';
import { PlumbBob } from '@/components/PlumbBob';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { sample } from '@/dev/sample-copy';
import { colors, spacing } from '@/theme/tokens';

// A dev-only page: every design-system component in each of its states, for the owner's eye and
// for /qa and /design-review at 390 by 844. Release builds send it back to the first screen.
export default function ComponentStates() {
  const [fixed, setFixed] = useState(false);
  if (!__DEV__) return <Redirect href="/" />;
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

        <Section title={sample.headings.banner}>
          <Banner message={sample.pilotNotice} />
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
