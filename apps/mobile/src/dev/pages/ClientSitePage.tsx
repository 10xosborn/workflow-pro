import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { clientSiteStates, type ClientSiteState } from '@/dev/fixtures/client-site';
import { SampleSitePhoto } from '@/dev/SampleSitePhoto';
import { PinReviewScreen, type PinReviewView } from '@/features/projects/PinReviewScreen';
import { SiteLeadScreen, type SiteLeadView } from '@/features/projects/SiteLeadScreen';
import { SpotReviewScreen, type SpotReviewView } from '@/features/projects/SpotReviewScreen';

const isState = (value: unknown): value is ClientSiteState => typeof value === 'string' && Object.hasOwn(clientSiteStates, value);

// The client's site record screens in one state, at /__states/client-site?state=<id>. Choosing and
// deciding move the demo on, so nothing on the page is dead.
export default function ClientSitePage() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: ClientSiteState = isState(asked) ? asked : 'site-lead';
  const entry = clientSiteStates[name] as {
    screen: 'site-lead' | 'pin' | 'spot';
    view: unknown;
    chosen?: string | null;
    offline?: boolean;
    retry?: ClientSiteState;
  };
  const [chosen, setChosen] = useState<string | null>(entry.chosen ?? null);
  const back = () => (router.canGoBack() ? router.back() : router.push('/__states'));
  const go = (next: ClientSiteState) => () => router.setParams({ state: next });
  // An error state's Try again loads the screen it failed to load.
  const onRetry = entry.retry ? go(entry.retry) : undefined;

  if (entry.screen === 'site-lead') {
    return (
      <SiteLeadScreen
        view={entry.view as SiteLeadView}
        chosen={chosen ?? entry.chosen ?? null}
        offline={entry.offline}
        onChoose={setChosen}
        onSave={back}
        onBack={back}
        onRetry={onRetry}
      />
    );
  }
  if (entry.screen === 'pin') {
    return (
      <PinReviewScreen view={entry.view as PinReviewView} offline={entry.offline} onBack={back} onConfirm={go('pin-confirmed')} onReject={back} onRetry={onRetry} />
    );
  }
  return (
    <SpotReviewScreen
      view={entry.view as SpotReviewView}
      offline={entry.offline}
      renderPhoto={(_path, photoId) => <SampleSitePhoto spot={photoId === 'photo-0' ? 'columns' : photoId === 'photo-3' ? 'back' : 'front'} courses={photoId === 'photo-0' ? 3 : 6} />}
      onBack={back}
      onDecide={back}
      onRetry={onRetry}
    />
  );
}
