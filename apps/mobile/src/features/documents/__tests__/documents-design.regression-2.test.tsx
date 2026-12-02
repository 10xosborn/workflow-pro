import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { documentsStates, type DocumentsStateName } from '@/dev/fixtures/documents';
import { components } from '@/theme/tokens';

import { DocumentsScreen } from '../DocumentsScreen';
import { firstStepOf, type WorkerDocument } from '../documents';

// Regression: FINDING-001 — adding the ID, the step towards "ID verified", was a white button
// Found by /design-review on 2026-12-02
// Report: design-audit-20261202, in gstack's project designs folder

const orange = components['button-primary'].backgroundColor;
type Element = ReturnType<typeof screen.getByRole>;

/** A button's face colour: Sink lays the face last, over its base. */
function faceColour(button: Element) {
  const face = button.children[button.children.length - 1];
  return face === undefined || typeof face === 'string' ? undefined : StyleSheet.flatten(face.props.style)?.backgroundColor;
}

/** The buttons on the screen with an orange face, by test ID. */
const orangeButtons = () =>
  screen
    .queryAllByRole('button')
    .filter((button) => faceColour(button) === orange)
    .map((button) => button.props.testID);

async function showList(name: DocumentsStateName) {
  const state = documentsStates[name];
  if (state.screen !== 'list') throw new Error(`${name} isn't a list state`);
  await render(<DocumentsScreen view={state.view} offline={false} onAdd={jest.fn()} onRemove={jest.fn()} onRetry={jest.fn()} onBack={jest.fn()} />);
}

const doc = (type: WorkerDocument['type'], status: WorkerDocument['status']): WorkerDocument => ({
  id: `${type}-${status}`,
  type,
  label: null,
  status,
  rejectCode: null,
  rejectNote: null,
  expiresOn: null,
  filesDeleted: false,
  createdAt: '2026-12-01T09:00:00Z',
});

describe('the first thing left to add, after the design review', () => {
  // Value: protects=the ID comes before the selfie, and a waiting document is never the next step;
  // fails_when=the order flips, or a pending, approved or missing document is misread; why_new=the
  // rule is new; seam=none; no_claim=none beyond protects
  it.each([
    ['nothing added', 'id', []],
    ['a Ghana Card waiting', 'selfie', [doc('ghana_card', 'pending')]],
    ['a passport waiting', 'selfie', [doc('passport', 'pending')]],
    ['both waiting', null, [doc('ghana_card', 'pending'), doc('selfie', 'pending')]],
    ['the card not accepted', 'id', [doc('ghana_card', 'rejected'), doc('selfie', 'pending')]],
    ['the card expired', 'id', [doc('ghana_card', 'expired'), doc('selfie', 'approved')]],
    ['the selfie not accepted', 'selfie', [doc('ghana_card', 'approved'), doc('selfie', 'rejected')]],
    ['both accepted', null, [doc('ghana_card', 'approved'), doc('selfie', 'approved')]],
  ] as const)('with %s, it is %s', (_, first, documents) => {
    expect(firstStepOf(documents)).toBe(first);
  });
});

describe('the documents screen, after the design review', () => {
  // Value: protects=the first missing ID document is the screen's one orange button; fails_when=every
  // add button is white again, or a second one turns orange; why_new=no test reads a button's kind;
  // seam=none; no_claim=the pixels (RNTL reads the face's style, not the screen)
  it('makes adding the ID the one orange button while nothing is added (FINDING-001)', async () => {
    await showList('list-empty');
    expect(orangeButtons()).toEqual(['documents-add-id']);
  });

  it("makes the selfie's Add it again the one orange button once the ID is accepted (FINDING-001)", async () => {
    await showList('list-not-accepted');
    expect(orangeButtons()).toEqual(['documents-add-selfie']);
  });

  it('has no orange button while both are waiting for review (FINDING-001)', async () => {
    await showList('list-waiting');
    expect(orangeButtons()).toEqual([]);
  });
});
