import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { checkInStates } from '@/dev/fixtures/check-in';

// Regression: FINDING-003, a check-in held for the phone's clock said so only in a plain sentence,
// the same weight as a hint, without DESIGN.md's in-review status (blue-50, an icon and a word).
// Found by /design-review on 2026-11-28.
// Report: ~/.gstack/projects/10xosborn-workflow-pro/designs/design-audit-20261128/design-audit-127.0.0.1.md

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}));

import { CheckInScreen } from '../CheckInScreen';

describe('a check-in held for the clock', () => {
  it('shows the in-review status above the reason', async () => {
    await render(<CheckInScreen view={checkInStates['clock-held']} />);
    expect(screen.getByText('Will be checked')).toBeOnTheScreen();
    expect(screen.getByText("Your phone's clock is 25 minutes out. This check-in will be checked before it counts.")).toBeOnTheScreen();
  });

  it("a clock a few minutes out isn't held, so it has no status", async () => {
    await render(<CheckInScreen view={checkInStates['clock-out']} />);
    expect(screen.queryByText('Will be checked')).toBeNull();
  });
});
