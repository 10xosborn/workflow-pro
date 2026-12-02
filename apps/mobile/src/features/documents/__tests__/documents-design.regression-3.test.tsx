import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';

import { documentsStates } from '@/dev/fixtures/documents';

import { DocumentsScreen } from '../DocumentsScreen';
import type { WorkerDocument } from '../documents';

// Regression: FINDING-004 — an "other" rejection said "Kraphtsmen's team didn't accept it." above the team's own note
// Found by /design-review on 2026-12-02
// Report: design-audit-20261202, in gstack's project designs folder

/** The list-not-accepted documents, with one document changed. */
function notAccepted(id: string, change: Partial<WorkerDocument>): WorkerDocument[] {
  const { view } = documentsStates['list-not-accepted'];
  if (view.status !== 'ready') throw new Error("list-not-accepted isn't ready");
  return view.documents.map((document) => (document.id === id ? { ...document, ...change } : document));
}

async function showDocuments(documents: WorkerDocument[]) {
  await render(
    <DocumentsScreen view={{ status: 'ready', documents, removingId: null }} offline={false} onAdd={jest.fn()} onRemove={jest.fn()} onRetry={jest.fn()} onBack={jest.fn()} />,
  );
}

describe("a rejected document's reason, after the design review", () => {
  // Value: protects=an "other" rejection with a note shows the note alone, under the pill that
  // already says "Not accepted"; fails_when=the general line comes back above the note;
  // why_new=no test reads a rejected document's facts; seam=none; no_claim=none beyond protects
  it("shows the team's note alone when the reason is other (FINDING-004)", async () => {
    await showDocuments(notAccepted('doc-other', {}));
    const row = within(screen.getByTestId('documents-row-doc-other'));
    expect(row.getByText('The certificate is for someone else.')).toBeOnTheScreen();
    expect(row.queryByText("Kraphtsmen's team didn't accept it.")).toBeNull();
  });

  // Value: protects=a rejection always gives a reason; fails_when=the fix drops the general line
  // when there is no note to stand in for it; why_new=as above; seam=none; no_claim=none beyond protects
  it('keeps the general line when the team left no note (FINDING-004)', async () => {
    await showDocuments(notAccepted('doc-other', { rejectNote: null }));
    expect(within(screen.getByTestId('documents-row-doc-other')).getByText("Kraphtsmen's team didn't accept it.")).toBeOnTheScreen();
  });

  // Value: protects=a named reason still shows beside the team's note; fails_when=the fix hides every
  // reason that has a note; why_new=as above; seam=none; no_claim=none beyond protects
  it('keeps a named reason beside a note (FINDING-004)', async () => {
    await showDocuments(notAccepted('doc-selfie', { rejectNote: 'Take it in daylight, facing the camera.' }));
    const row = within(screen.getByTestId('documents-row-doc-selfie'));
    expect(row.getByText("The selfie doesn't match the photo on your ID.")).toBeOnTheScreen();
    expect(row.getByText('Take it in daylight, facing the camera.')).toBeOnTheScreen();
  });
});
