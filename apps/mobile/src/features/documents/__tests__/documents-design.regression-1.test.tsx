import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent, within } from '@testing-library/react-native';

import { documentsStates, type DocumentsStateName } from '@/dev/fixtures/documents';

import { DocumentsScreen } from '../DocumentsScreen';

// Regressions from slice 1.3's /design-review (2 Dec 2026), report in gstack's project designs folder
// (design-audit-20261202).
async function showList(name: DocumentsStateName) {
  const state = documentsStates[name];
  if (state.screen !== 'list') throw new Error(`${name} isn't a list state`);
  const handlers = { onAdd: jest.fn(), onRemove: jest.fn(), onRetry: jest.fn(), onBack: jest.fn() };
  await render(<DocumentsScreen view={state.view} offline={'offline' in state ? (state.offline ?? false) : false} {...handlers} />);
  return handlers;
}

describe('the documents screen, after the design review', () => {
  // Value: protects=a document that wasn't accepted carries its own "Add it again" inside its block;
  // fails_when=the button moves back between blocks, where it reads as the next document's;
  // why_new=the existing test presses the button but not where it sits; seam=none; no_claim=the
  // rendered layout (RNTL reads the tree, not pixels)
  it("keeps a rejected document's Add it again inside its own block (FINDING-003)", async () => {
    const handlers = await showList('list-not-accepted');
    const selfie = screen.getByTestId('documents-row-doc-selfie');
    expect(within(selfie).getByRole('button', { name: 'Add it again' })).toBeOnTheScreen();
    expect(within(screen.getByTestId('documents-row-doc-card')).queryByRole('button', { name: 'Add it again' })).toBeNull();
    await userEvent.setup().press(within(selfie).getByRole('button', { name: 'Add it again' }));
    expect(handlers.onAdd).toHaveBeenCalledWith('selfie');
  });
});
