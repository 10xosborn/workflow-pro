import { useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking } from 'react-native';

import type { Fix } from '@/components/SettingOut';
import { failureKey } from '@/features/account/failures';
import { useConsents, useGiveConsents } from '@/features/account/queries';
import type { Anchor } from '@/features/outbox/anchor';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

import type { CheckInView, Outcome } from './check-in';
import { bestOf, blockedOutcome, checkInArgs, clockMinutesOut, fixOf, outcomeOfSampling, pinMarkOf } from './check-in-flow';
import { CheckInScreen } from './CheckInScreen';
import { onPhone } from './contract-overview';
import { useContractOverview } from './queries';
import { useLocationSampling } from './use-location-sampling';
import { wayInStep, type Permission } from './way-in';
import { WayInScreen } from './WayInScreen';

/** A check-in saved on this screen: the success moment, then "Saved on your phone" until it sends. */
type Saved = { id: string; at: string; fix: Fix };

/** How long a check-in with signal waits for a fresh clock anchor before it goes with the last one. */
const anchorWaitMs = 5000;

const permissionOf = (response: { status: string } | null): Permission =>
  response === null ? null : response.status === 'granted' ? 'granted' : response.status === 'denied' ? 'denied' : 'undetermined';

function settleWithin<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/**
 * The check-in (PLAN.md sections 9.2 and 14; P3 build sheet, step 6): the way in on the first
 * one, then up to 30 seconds of readings against the contract's rules, and the capture saved in
 * the outbox, which sends it now or when there's signal. Section 14's rows that need no reading
 * come first: the first day ahead, or a check-in already open, saved on the phone or recorded.
 */
export function CheckInFlow({ userId, contractId }: { userId: string; contractId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  const overview = useContractOverview(contractId);
  const consents = useConsents(userId);
  const give = useGiveConsents(userId);
  const [locationPermission, requestLocation] = Location.useForegroundPermissions();
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [notice, setNotice] = useState<string>();

  const seen = overview.data ? onPhone(overview.data, outbox.waiting, Date.now(), { anchor: outbox.anchor, readAt: overview.dataUpdatedAt }) : undefined;
  const blocked = seen ? blockedOutcome(seen) : undefined;
  const step = seen
    ? wayInStep({
        consents: seen.consents,
        // Unreadable, it counts as given: the row then points to the settings, which say how it stands.
        locationGiven: consents.data?.location.given ?? (consents.isError ? true : undefined),
        location: permissionOf(locationPermission),
        camera: permissionOf(cameraPermission),
      })
    : 'reading';
  const measuring = seen !== undefined && outbox.ready && saved === null && blocked === undefined && step === null;
  const { sampling, restart } = useLocationSampling(measuring);

  // A refusal of this screen's own check-in comes back here, and the screen reads the contract again.
  const refetch = overview.refetch;
  useEffect(() => {
    if (saved === null) return;
    const refused = outbox.notAccepted.find((command) => command.id === saved.id);
    if (refused === undefined) return;
    const reason = refused.notAccepted?.reason;
    setSaved(null);
    setNotice(reason?.kind === 'refused' ? t(failureKey({ code: reason.code })) : t('checkIn.notAccepted'));
    void refetch();
  }, [saved, outbox.notAccepted, t, refetch]);

  // Back from the phone's settings, it looks again.
  const phase = sampling.phase;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && (phase === 'denied' || phase === 'approximate')) restart();
    });
    return () => subscription.remove();
  }, [phase, restart]);

  const projectName = seen?.contract.project_name ?? '';
  const onBack = () => goBack(router);

  if (seen === undefined) {
    const view: CheckInView = overview.isError ? { status: 'error', projectName } : { status: 'loading', projectName };
    return <CheckInScreen view={view} onBack={onBack} onRetry={() => void overview.refetch()} />;
  }

  // Before the way in: the rows that need no consent.
  const first = saved === null && blocked !== undefined && blocked.kind !== 'consent-off' ? blocked : undefined;
  if (saved === null && first === undefined && (step === 'consent' || step === 'location' || step === 'camera')) {
    const ask = (request: () => Promise<unknown>) => () => {
      setAsking(true);
      void request().finally(() => setAsking(false));
    };
    return (
      <WayInScreen
        step={step}
        projectName={projectName}
        offline={!online}
        working={step === 'consent' ? give.isPending : asking}
        error={step === 'consent' && give.isError ? t(failureKey(give.error)) : undefined}
        onBack={onBack}
        onAgree={(given) => give.mutate(given)}
        onContinue={step === 'location' ? ask(requestLocation) : ask(requestCamera)}
        onOpenPrivacy={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })}
      />
    );
  }
  if (saved === null && first === undefined && (step === 'reading' || !outbox.ready)) {
    return <CheckInScreen view={{ status: 'loading', projectName }} onBack={onBack} />;
  }

  const best = bestOf(sampling);
  const outcome: Outcome = saved
    ? { kind: 'checked-in', at: saved.at, fix: saved.fix, queued: outbox.waiting.some((command) => command.id === saved.id) }
    : (blocked ?? outcomeOfSampling(seen.rules, sampling));

  const checkIn = async () => {
    if (best === null || saving) return;
    setSaving(true);
    setNotice(undefined);
    try {
      // The anchor comes first: one taken after the capture would look like a restart since it.
      const anchor: Anchor | null = online ? await settleWithin(outbox.refreshAnchor(), anchorWaitMs, outbox.anchor) : outbox.anchor;
      const capturedAt = outbox.phoneClock.deviceNow();
      const uptimeMs = await outbox.phoneClock.uptimeMs();
      const id = Crypto.randomUUID();
      await outbox.save({
        id,
        kind: 'check_in',
        contractId,
        createdAt: capturedAt.getTime(),
        args: checkInArgs({ id, contractId, reading: best, capturedAt, uptimeMs, anchor, deviceModel: Device.modelName ?? null }),
        needs: null,
      });
      setSaved({ id, at: capturedAt.toISOString(), fix: fixOf(seen.rules, best) });
    } catch {
      setNotice(t('checkIn.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const pin = pinMarkOf(seen.rules);
  return (
    <CheckInScreen
      view={{ status: 'ready', checkIn: { projectName, pin, outcome, clockMinutesOut: clockMinutesOut(outbox.anchor) } }}
      saving={saving}
      notice={notice}
      onBack={onBack}
      onCheckIn={() => void checkIn()}
      onCheckInAnyway={() => void checkIn()}
      onTryAgain={restart}
      onOpenMaps={
        pin.latitude !== undefined && pin.longitude !== undefined
          ? () => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`).catch(() => {})
          : undefined
      }
      onOpenConsent={() => router.push('/settings/consents')}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
    />
  );
}
