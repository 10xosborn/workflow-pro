import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { documentsStates } from '@/dev/fixtures/documents';
import type { WorkerDocument } from '@/features/documents/documents';
import { components } from '@/theme/tokens';

import { StepsContext } from '../ProfileStepFrame';
import { VerifyStepScreen } from '../VerifyStepScreen';
import { stepsFor } from '../worker-profile';

// Regression: FINDING-001 — the verify step's orange button was "Verify later", and adding the ID a white one
// Found by /design-review on 2026-12-02
// Report: design-audit-20261202, in gstack's project designs folder

const orange = components['button-primary'].backgroundColor;
const white = components['button-secondary'].backgroundColor;
type Element = ReturnType<typeof screen.getByRole>;

/** A button's face colour: Sink lays the face last, over its base. */
function faceColour(button: Element) {
  const face = button.children[button.children.length - 1];
  return face === undefined || typeof face === 'string' ? undefined : StyleSheet.flatten(face.props.style)?.backgroundColor;
}

const orangeCount = () => screen.queryAllByRole('button').filter((button) => faceColour(button) === orange).length;

async function showStep(documents: WorkerDocument[]) {
  const onGoOn = jest.fn();
  await render(
    <StepsContext.Provider value={stepsFor(true)}>
      <VerifyStepScreen
        view={{ status: 'ready', documents, removingId: null }}
        offline={false}
        onAdd={jest.fn()}
        onRemove={jest.fn()}
        onRetry={jest.fn()}
        onGoOn={onGoOn}
        back={{ label: 'Back to Your trade', onPress: jest.fn() }}
      />
    </StepsContext.Provider>,
  );
  return onGoOn;
}

describe('the verify step, after the design review', () => {
  // Value: protects=before an ID is added, adding it is the step's orange button and "Verify later"
  // is a white one that still moves on; fails_when=the slab's orange "Verify later" comes back;
  // why_new=no test reads the step's buttons; seam=none; no_claim=the pixels (RNTL reads face styles)
  it('makes adding the ID the orange button, and Verify later a white one, before an ID is added (FINDING-001)', async () => {
    const onGoOn = await showStep(documentsStates['verify-start'].documents);
    expect(faceColour(screen.getByRole('button', { name: 'Add your Ghana Card or passport' }))).toBe(orange);
    expect(screen.queryByRole('button', { name: 'Go on' })).toBeNull();
    const later = screen.getByRole('button', { name: 'Verify later' });
    expect(faceColour(later)).toBe(white);
    expect(orangeCount()).toBe(1);
    await userEvent.setup().press(later);
    expect(onGoOn).toHaveBeenCalledTimes(1);
  });

  // Value: protects=once an ID is added, "Go on" in the slab is the one orange button; fails_when=the
  // selfie's button turns orange beside it, or "Verify later" stays; why_new=as above; seam=none;
  // no_claim=the pixels (RNTL reads face styles)
  it('makes Go on the one orange button once an ID is added (FINDING-001)', async () => {
    const idOnly = documentsStates['verify-started'].documents.filter((document) => document.type !== 'selfie');
    const onGoOn = await showStep(idOnly);
    const goOn = screen.getByRole('button', { name: 'Go on' });
    expect(faceColour(goOn)).toBe(orange);
    expect(faceColour(screen.getByRole('button', { name: 'Take your selfie' }))).toBe(white);
    expect(screen.queryByRole('button', { name: 'Verify later' })).toBeNull();
    expect(orangeCount()).toBe(1);
    await userEvent.setup().press(goOn);
    expect(onGoOn).toHaveBeenCalledTimes(1);
  });
});
