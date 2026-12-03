import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TextLink } from '@/components/Button';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import { approvalStates } from '@/dev/fixtures/approval';
import { checkInStates } from '@/dev/fixtures/check-in';
import { clientSiteStates } from '@/dev/fixtures/client-site';
import { clientProjectStates, type ClientProjectState } from '@/dev/fixtures/client-project';
import { myWorkStates } from '@/dev/fixtures/my-work';
import { pinStates } from '@/dev/fixtures/pin';
import { documentsStates } from '@/dev/fixtures/documents';
import { employerStates } from '@/dev/fixtures/employer';
import { profileStates } from '@/dev/fixtures/profile';
import { projectStates } from '@/dev/fixtures/projects';
import { sendingStates } from '@/dev/fixtures/sending';
import { signInStates } from '@/dev/fixtures/sign-in';
import { spotCameraStates } from '@/dev/fixtures/spot-camera';
import { spotSeriesStates } from '@/dev/fixtures/spot-series';
import { wayInStates } from '@/dev/fixtures/way-in';
import { workerContractStates } from '@/dev/fixtures/worker-contract';
import { sample } from '@/dev/sample-copy';
import { colors, spacing } from '@/theme/tokens';

// The client project states built on P4's pilot week: approvals and payments recorded outside the
// app, which return with slices 2.5 and 2.6 (docs/DECISIONS.md, 23 and 28 Nov 2026). They stay, under
// their own heading, so a review of today's screens doesn't judge them.
const clientProjectLater: readonly ClientProjectState[] = ['item-waiting', 'record-payment', 'up-to-date', 'offline', 'no-crew'];
const clientProjectToday = (Object.keys(clientProjectStates) as ClientProjectState[]).filter((state) => !clientProjectLater.includes(state));

// The state picker at /__states (PLAN.md, section 14, Phase 0 states): every hero screen in every
// state, each at its own address, for the owner, /qa and /design-review.
export default function StatePickerPage() {
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="title" role="heading">
          {sample.picker.title}
        </Text>
        <Text variant="body" color="ink-secondary">
          {sample.picker.intro}
        </Text>
        <Section title={sample.picker.components}>
          <TextLink label={sample.picker.componentsLink} onPress={() => router.push('/__states/components')} />
        </Section>
        <Section title={sample.picker.signIn}>
          {Object.keys(signInStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/sign-in', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.projects}>
          {Object.keys(projectStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/projects', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.myWork}>
          {Object.keys(myWorkStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/my-work', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.profile}>
          {Object.keys(profileStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/profile', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.documents}>
          {Object.keys(documentsStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/documents', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.employer}>
          {Object.keys(employerStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/employer', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.clientProject}>
          {clientProjectToday.map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/client-project', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.clientSite}>
          {Object.keys(clientSiteStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/client-site', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.clientProjectLater}>
          {clientProjectLater.map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/client-project', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.approval}>
          {Object.keys(approvalStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/approval', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.workerContract}>
          {Object.keys(workerContractStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/worker-contract', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.wayIn}>
          {Object.keys(wayInStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/way-in', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.checkIn}>
          {Object.keys(checkInStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/check-in', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.pin}>
          {Object.keys(pinStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/pin', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.spotCamera}>
          {Object.keys(spotCameraStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/spot-camera', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.sending}>
          {Object.keys(sendingStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/sending', params: { state } })} />
          ))}
        </Section>
        <Section title={sample.picker.spotSeries}>
          {Object.keys(spotSeriesStates).map((state) => (
            <TextLink key={state} label={state} onPress={() => router.push({ pathname: '/__states/spot-series', params: { state, spot: 'front' } })} />
          ))}
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, gap: spacing.lg },
});
