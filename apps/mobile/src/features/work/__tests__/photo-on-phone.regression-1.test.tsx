import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { workerContractStates } from '@/dev/fixtures/worker-contract';

import { WorkerContractScreen } from '../WorkerContractScreen';

// Regression: FINDING-011, a photo taken offline counted at once ("2 of 4 spots photographed"),
// with nothing on the contract saying it hadn't reached the client; and, once that was fixed, a
// day fully offline showed two near-identical "saved on your phone" statuses.
// Found by /design-review on 2026-11-28.
// Report: ~/.gstack/projects/10xosborn-workflow-pro/designs/design-audit-20261128/design-audit-127.0.0.1.md

const tabs: TabItem[] = [
  { key: 'my-work', label: 'My work', icon: 'hard-hat', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];

describe('photos still on the phone', () => {
  it('a photo waiting to send says so on the contract', async () => {
    await render(<WorkerContractScreen view={workerContractStates['photo-on-phone']} tabs={tabs} />);
    expect(screen.getByText('1 photo saved on your phone. It will send when you have signal.')).toBeOnTheScreen();
  });

  it('with the check-in waiting too, one status names both', async () => {
    await render(<WorkerContractScreen view={workerContractStates['offline-photo']} tabs={tabs} />);
    expect(screen.getByText('Your check-in and 1 photo are saved on your phone. They will send when you have signal.')).toBeOnTheScreen();
    expect(screen.queryByText('Saved on your phone. It will send when you have signal.')).toBeNull();
  });

  it('after checking out offline, one status names the check-out and the photos', async () => {
    const base = workerContractStates['offline-photo'];
    if (base.status !== 'ready') throw new Error('the fixture is ready');
    const out = { ...base, contract: { ...base.contract, today: { kind: 'out' as const, at: '2026-10-30T16:30:00Z', queued: true }, photosOnPhone: 2 } };
    await render(<WorkerContractScreen view={out} tabs={tabs} />);
    expect(screen.getByText('Your check-out and 2 photos are saved on your phone. They will send when you have signal.')).toBeOnTheScreen();
  });

  it('nothing on the phone, no status', async () => {
    await render(<WorkerContractScreen view={workerContractStates['photos-to-take']} tabs={tabs} />);
    expect(screen.queryByText(/saved on your phone/i)).toBeNull();
  });
});
