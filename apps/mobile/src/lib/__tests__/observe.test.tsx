import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { useObserve } from 'expo-observe';

import { observeConfig, useMarkInteractive } from '../observe';

// Value: protects=route parameters that hold personal data or name a record never leave the phone
// in Observe's reports, and a screen marks itself ready only once its content shows; fails_when=a
// filtered key goes, or the hook marks while the screen still loads; why_new=nothing covered
// Observe; seam=none; no_claim=what Observe's native layer sends (the module is mocked)
describe('Expo Observe', () => {
  it('keeps phone numbers, emails and record ids out of what a screen reports', () => {
    const router = observeConfig.integrations?.['expo-router'];
    expect(typeof router === 'object' ? router.filteredParams : undefined).toEqual(['phone', 'email', 'id', 'spotId']);
    expect(observeConfig.networkTraces).toBeUndefined();
  });

  describe('useMarkInteractive', () => {
    const { markInteractive } = useObserve() as unknown as { markInteractive: ReturnType<typeof jest.fn> };
    beforeEach(() => {
      markInteractive.mockClear();
    });

    function Screen({ ready }: { ready: boolean }) {
      useMarkInteractive(ready);
      return null;
    }

    it('marks the screen ready once its content shows, not while it loads', async () => {
      const view = await render(<Screen ready={false} />);
      expect(markInteractive).not.toHaveBeenCalled();
      await view.rerender(<Screen ready />);
      expect(markInteractive).toHaveBeenCalledTimes(1);
    });
  });
});
