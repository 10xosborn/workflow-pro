import { checkHistory, ghanaDate, isMeterField, parseYears, publishFields, tidySkillName, type HistoryInput, type MeterField } from '@workflow-pro/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { PlumbBob } from '@/components/PlumbBob';
import { Text } from '@/components/Text';
import { failureKey, refusalParams } from '@/features/account/failures';
import { DocumentsPanel } from '@/features/documents/DocumentsScreen';
import { idCheck } from '@/features/documents/documents';
import { useDocuments, useRemoveDocument, useUploadsOpen } from '@/features/documents/queries';
import { AboutStepScreen } from '@/features/profile/AboutStepScreen';
import type { PlaceResults } from '@/features/profile/AreaField';
import { AvailabilityStepScreen } from '@/features/profile/AvailabilityStepScreen';
import { pickPortrait } from '@/features/profile/portrait-file';
import { ProfileStepFrame, StepsContext } from '@/features/profile/ProfileStepFrame';
import {
  useAddCustomSkill,
  useAddHistory,
  useConfirmEmail,
  usePortraitUrl,
  usePublish,
  useRemoveHistory,
  useSaveAbout,
  useSaveAvailability,
  useSaveTrade,
  useSkills,
  useTrades,
  useWorkerProfile,
  type PortraitChange,
} from '@/features/profile/queries';
import { ReviewStepScreen } from '@/features/profile/ReviewStepScreen';
import { TradeStepScreen } from '@/features/profile/TradeStepScreen';
import {
  aboutValues,
  availabilityValues,
  busyUntilRange,
  checkAbout,
  checkAvailability,
  checkCustomSkill,
  checkTrade,
  isBuildStep,
  meterOf,
  nextStep,
  stepFor,
  stepsFor,
  tradeValues,
  type BuildStep,
  type SkillRef,
  type TradeRef,
  type WorkerProfile,
} from '@/features/profile/worker-profile';
import { usePlaceSearch } from '@/features/projects/queries';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';
import { spacing } from '@/theme/tokens';

export default function ProfileBuildRoute() {
  const session = useSession();
  const { step, mode } = useLocalSearchParams<{ step?: string; mode?: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  if (!isBuildStep(step)) return <Redirect href="/profile" />;
  return <ProfileBuild key={step} userId={session.session.user.id} step={step} mode={mode === 'edit' ? 'edit' : 'build'} />;
}

/**
 * The steps the worker goes through: "Verify who you are" joins as step 3 while ID uploads are open
 * (slice 1.3, the owner's answer of 1 Dec 2026), and a link to it while they're closed goes on.
 */
function ProfileBuild({ userId, step, mode }: { userId: string; step: BuildStep; mode: 'build' | 'edit' }) {
  const uploadsOpen = useUploadsOpen();
  if (step === 'verify' && uploadsOpen.data === false) {
    return <Redirect href={{ pathname: '/profile/build/[step]', params: { step: 'availability', mode: 'build' } }} />;
  }
  const steps = stepsFor(uploadsOpen.data === true);
  return (
    <StepsContext.Provider value={steps}>
      {/* A step waits for the setting, as it waits for the profile, so it counts and goes on by the right list. */}
      <ProfileBuildStep userId={userId} step={step} mode={mode} steps={steps} stepsReady={!uploadsOpen.isPending} />
    </StepsContext.Provider>
  );
}

type StepProps = {
  userId: string;
  profile: WorkerProfile;
  mode: 'build' | 'edit';
  offline: boolean;
  /** After a save: on to the next step, or back to the profile. */
  onSaved: () => void;
  back: { label: string; onPress: () => void };
};

/**
 * Building the profile, a step at a time, or editing one section from the Profile tab (slice 1.2,
 * steps 4 and 5). Each step saves when the worker goes on; what they typed stays on the screen.
 */
function ProfileBuildStep({
  userId,
  step,
  mode,
  steps,
  stepsReady,
}: {
  userId: string;
  step: BuildStep;
  mode: 'build' | 'edit';
  steps: readonly BuildStep[];
  stepsReady: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const profile = useWorkerProfile(userId);
  const trades = useTrades();
  const skills = useSkills(userId);

  const toProfile = () => router.dismissTo('/profile');
  const goTo = (to: BuildStep) => router.replace({ pathname: '/profile/build/[step]', params: { step: to, mode: 'build' } });
  const before = steps.indexOf(step) > 0 ? steps[steps.indexOf(step) - 1] : undefined;
  const back =
    mode === 'build' && before
      ? { label: t('profile.build.backToStep', { step: t(`profile.step.${before}.title`) }), onPress: () => goTo(before) }
      : { label: t('profile.build.backToProfile'), onPress: toProfile };
  const onSaved = () => {
    const next = nextStep(step, steps);
    if (mode === 'build' && next) goTo(next);
    else toProfile();
  };

  if (!profile.data || !trades.data || !skills.data || !stepsReady) {
    const failed = profile.isError || trades.isError || skills.isError;
    return (
      <ProfileStepFrame step={step} mode={mode} offline={!online} action={{ label: t('profile.build.saveAndGoOn'), onPress: () => {}, disabled: true }} back={back}>
        {failed ? (
          <EmptyState
            message={t('profile.loadFailed')}
            action={{
              label: t('state.retry'),
              onPress: () => {
                void profile.refetch();
                void trades.refetch();
                void skills.refetch();
              },
            }}
          />
        ) : (
          <View style={styles.waiting} accessibilityLabel={t('profile.loading')}>
            <PlumbBob size={88} />
          </View>
        )}
      </ProfileStepFrame>
    );
  }

  const props: StepProps = { userId, profile: profile.data, mode, offline: !online, onSaved, back };
  if (step === 'about') return <AboutStep {...props} />;
  if (step === 'trade') return <TradeStep {...props} trades={trades.data} skills={skills.data} />;
  if (step === 'verify') return <VerifyStep {...props} />;
  if (step === 'availability') return <AvailabilityStep {...props} />;
  return <ReviewStep {...props} onAdd={(field) => goTo(stepFor(field))} onFinishLater={toProfile} />;
}

/**
 * Step 3 while ID uploads are open: the worker's ID, selfie and certificates (slice 1.3, step 5),
 * added from the documents screens. Nothing here is needed to publish, so "Verify later" goes on.
 */
function VerifyStep({ userId, offline, onSaved, back }: StepProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const documents = useDocuments(userId);
  const remove = useRemoveDocument(userId);
  const started = documents.data ? idCheck(documents.data).id !== null : false;
  return (
    <ProfileStepFrame
      step="verify"
      mode="build"
      offline={offline}
      action={{ label: started ? t('profile.verify.goOn') : t('profile.verify.later'), onPress: onSaved }}
      back={back}
      testID="profile-verify-step"
    >
      <Text color="ink-secondary">{t('profile.verify.intro')}</Text>
      {documents.data ? (
        <DocumentsPanel
          view={{ status: 'ready', documents: documents.data, removingId: remove.isPending ? (remove.variables ?? null) : null, error: remove.error ? t(failureKey(remove.error)) : undefined }}
          offline={offline}
          onAdd={(kind) => router.push({ pathname: '/profile/documents/add', params: { kind } })}
          onRemove={(id) => remove.mutate(id)}
          intro={false}
        />
      ) : documents.isError ? (
        <EmptyState message={t('profile.loadFailed')} action={{ label: t('state.retry'), onPress: () => void documents.refetch() }} />
      ) : (
        <View style={styles.waiting} accessibilityLabel={t('documents.loading')}>
          <PlumbBob size={88} />
        </View>
      )}
    </ProfileStepFrame>
  );
}

function AboutStep({ userId, profile, mode, offline, onSaved, back }: StepProps) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => aboutValues(profile));
  const [tried, setTried] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const search = usePlaceSearch(placeQuery);
  const [portrait, setPortrait] = useState<PortraitChange>({ kind: 'keep' });
  const [portraitProblem, setPortraitProblem] = useState<'denied' | 'failed'>();
  const [emailCode, setEmailCode] = useState<{ email: string; code: string } | null>(null);
  const saved = usePortraitUrl(portrait.kind === 'keep' ? profile.portraitPath : null);
  const save = useSaveAbout(userId);
  const confirm = useConfirmEmail(userId);

  const placeResults: PlaceResults =
    placeQuery.trim().length < 2
      ? { status: 'idle' }
      : search.isError
        ? { status: 'error' }
        : search.data
          ? { status: 'done', places: search.data }
          : { status: 'searching' };
  const pick = async (from: 'camera' | 'photos') => {
    setPortraitProblem(undefined);
    try {
      const picked = await pickPortrait(from);
      if (picked.status === 'picked') setPortrait({ kind: 'new', uri: picked.uri });
      if (picked.status === 'denied') setPortraitProblem('denied');
    } catch {
      setPortraitProblem('failed');
    }
  };

  return (
    <AboutStepScreen
      view={{
        mode,
        values,
        problems: tried ? checkAbout(values, profile.email) : {},
        phone: profile.phone,
        placeQuery,
        placeResults,
        portraitUri: portrait.kind === 'new' ? portrait.uri : portrait.kind === 'keep' ? saved.data : undefined,
        portraitProblem,
        emailCode: emailCode
          ? { ...emailCode, confirming: confirm.isPending, error: confirm.isError ? t(failureKey(confirm.error)) : undefined }
          : undefined,
        saving: save.isPending,
        error: save.isError ? t(failureKey(save.error)) : undefined,
      }}
      offline={offline}
      onChange={setValues}
      onPlaceQuery={setPlaceQuery}
      onTakePortrait={() => void pick('camera')}
      onChoosePortrait={() => void pick('photos')}
      onRemovePortrait={() => setPortrait({ kind: 'remove' })}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      onCodeChange={(code) => setEmailCode((current) => (current ? { ...current, code } : current))}
      onConfirmEmail={() => {
        if (emailCode) confirm.mutate({ email: emailCode.email, code: emailCode.code }, { onSuccess: onSaved });
      }}
      onSkipEmail={onSaved}
      onSave={() => {
        setTried(true);
        if (Object.keys(checkAbout(values, profile.email)).length > 0) return;
        save.mutate(
          { values, portrait, savedEmail: profile.email, started: profile.started },
          { onSuccess: ({ sentTo }) => (sentTo ? setEmailCode({ email: sentTo, code: '' }) : onSaved()) },
        );
      }}
      back={back}
    />
  );
}

function TradeStep({ userId, profile, mode, offline, onSaved, back, trades, skills }: StepProps & { trades: TradeRef[]; skills: SkillRef[] }) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => tradeValues(profile));
  const [tried, setTried] = useState(false);
  const [custom, setCustom] = useState<{ tradeId: string; name: string; tried: boolean } | null>(null);
  const [historyDraft, setHistoryDraft] = useState<HistoryInput | null>(null);
  const [historyTried, setHistoryTried] = useState(false);
  // True from the slab's press until the trades and any typed job or skill are all saved.
  const [finishing, setFinishing] = useState(false);
  const save = useSaveTrade(userId);
  const addCustom = useAddCustomSkill(userId);
  const addHistory = useAddHistory(userId);
  const removeHistory = useRemoveHistory(userId);

  const customProblem = custom?.tried ? checkCustomSkill(custom.name) : null;
  const historyProblems = historyDraft && historyTried ? checkHistory(historyDraft) : {};
  const failure = save.error ?? removeHistory.error;

  return (
    <TradeStepScreen
      view={{
        mode,
        values,
        problems: tried ? checkTrade(values) : {},
        trades,
        skills,
        custom: custom
          ? {
              tradeId: custom.tradeId,
              name: custom.name,
              adding: addCustom.isPending || (save.isPending && addCustom.isIdle),
              error: customProblem
                ? t(customProblem === 'length' ? 'profile.trade.problem.customLength' : 'profile.trade.problem.customCharacters')
                : addCustom.isError
                  ? t(failureKey(addCustom.error))
                  : undefined,
            }
          : null,
        history: profile.history,
        historyDraft: historyDraft
          ? { ...historyDraft, problems: historyProblems, adding: addHistory.isPending, error: addHistory.isError ? t(failureKey(addHistory.error)) : undefined }
          : null,
        removingHistoryId: removeHistory.isPending ? (removeHistory.variables ?? null) : null,
        saving: save.isPending || finishing,
        error: failure ? t(failureKey(failure)) : undefined,
      }}
      offline={offline}
      onChange={setValues}
      onCustomOpen={(tradeId) => setCustom({ tradeId, name: '', tried: false })}
      onCustomName={(name) => setCustom((current) => (current ? { ...current, name } : current))}
      onAddCustom={() => {
        if (!custom) return;
        setCustom({ ...custom, tried: true });
        if (checkCustomSkill(custom.name) !== null) return;
        // The trade has to be saved before a skill of the worker's own can join it.
        save.mutate(
          { saved: profile, values },
          {
            onSuccess: () =>
              addCustom.mutate(
                { tradeId: custom.tradeId, name: tidySkillName(custom.name) },
                {
                  onSuccess: (skill) => {
                    setValues((current) => (current.skills.includes(skill.id) ? current : { ...current, skills: [...current.skills, skill.id] }));
                    setCustom(null);
                  },
                },
              ),
          },
        );
      }}
      onHistoryOpen={() => {
        setHistoryTried(false);
        setHistoryDraft({ role: '', company: '', years: '', town: '' });
      }}
      onHistoryChange={setHistoryDraft}
      onAddHistory={() => {
        if (!historyDraft) return;
        setHistoryTried(true);
        if (Object.keys(checkHistory(historyDraft)).length > 0) return;
        addHistory.mutate(
          { role: historyDraft.role.trim(), company: historyDraft.company.trim(), years: parseYears(historyDraft.years) ?? 0, town: historyDraft.town.trim() || null },
          { onSuccess: () => setHistoryDraft(null) },
        );
      }}
      onHistoryCancel={() => setHistoryDraft(null)}
      onRemoveHistory={(id) => removeHistory.mutate(id)}
      onSave={() => {
        setTried(true);
        if (Object.keys(checkTrade(values)).length > 0) return;
        // The slab's button keeps what was typed into an open job or skill: it adds them too, or
        // stays to show what's wrong with them (/design-review, FINDING-002).
        const job = historyDraft && Object.values(historyDraft).some((field) => field.trim() !== '') ? historyDraft : null;
        const typedSkill = custom && custom.name.trim() !== '' ? custom : null;
        if (job) {
          setHistoryTried(true);
          if (Object.keys(checkHistory(job)).length > 0) return;
        }
        if (typedSkill) {
          setCustom({ ...typedSkill, tried: true });
          if (checkCustomSkill(typedSkill.name) !== null) return;
        }
        setFinishing(true);
        save.mutate(
          { saved: profile, values },
          {
            onSuccess: async () => {
              try {
                if (typedSkill) {
                  const skill = await addCustom.mutateAsync({ tradeId: typedSkill.tradeId, name: tidySkillName(typedSkill.name) });
                  // As "Add the skill" does: chosen and its form closed, so a retry after a failed
                  // job keeps it rather than saving the trades without it.
                  setValues((current) => (current.skills.includes(skill.id) ? current : { ...current, skills: [...current.skills, skill.id] }));
                  setCustom(null);
                }
                if (job) {
                  await addHistory.mutateAsync({ role: job.role.trim(), company: job.company.trim(), years: parseYears(job.years) ?? 0, town: job.town.trim() || null });
                }
              } catch {
                // Its own form says why, and the step stays with nothing lost.
                setFinishing(false);
                return;
              }
              setFinishing(false);
              onSaved();
            },
            onError: () => setFinishing(false),
          },
        );
      }}
      back={back}
    />
  );
}

function AvailabilityStep({ userId, profile, mode, offline, onSaved, back }: StepProps) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => availabilityValues(profile));
  const [tried, setTried] = useState(false);
  const save = useSaveAvailability(userId);
  const now = new Date();
  return (
    <AvailabilityStepScreen
      view={{
        mode,
        values,
        problems: tried ? checkAvailability(values) : {},
        startRange: { first: ghanaDate(now), last: busyUntilRange(now).last },
        saving: save.isPending,
        error: save.isError ? t(failureKey(save.error)) : undefined,
      }}
      offline={offline}
      onChange={setValues}
      onSave={() => {
        setTried(true);
        if (Object.keys(checkAvailability(values)).length > 0) return;
        save.mutate(values, { onSuccess: onSaved });
      }}
      back={back}
    />
  );
}

function ReviewStep({ userId, profile, offline, back, onAdd, onFinishLater }: StepProps & { onAdd: (field: MeterField) => void; onFinishLater: () => void }) {
  const { t } = useTranslation();
  const publish = usePublish(userId);
  const portrait = usePortraitUrl(profile.card?.portraitPath ?? null);
  // A refusal names what's missing; until then the profile's own list says.
  const named = publish.isError ? refusalParams(publish.error).missing : undefined;
  const needs = Array.isArray(named) ? named.filter(isMeterField) : publishFields.filter((field) => profile.missing.includes(field));
  return (
    <ReviewStepScreen
      view={{
        card: profile.card,
        portraitUri: portrait.data,
        meter: meterOf(profile),
        needs,
        published: profile.publishedAt !== null,
        publishing: publish.isPending,
        error: publish.isError ? t(failureKey(publish.error)) : undefined,
      }}
      offline={offline}
      onPublish={() => publish.mutate(undefined, { onSuccess: onFinishLater })}
      onAdd={onAdd}
      onFinishLater={onFinishLater}
      back={back}
    />
  );
}

const styles = StyleSheet.create({
  waiting: { alignItems: 'center', paddingVertical: spacing['2xl'] },
});
