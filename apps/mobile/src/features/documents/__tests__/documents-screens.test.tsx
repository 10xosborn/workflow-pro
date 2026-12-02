import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Text } from '@/components/Text';
import { documentsStates, type DocumentsStateName } from '@/dev/fixtures/documents';
import { ProfileStepFrame, StepsContext } from '@/features/profile/ProfileStepFrame';
import { stepsFor } from '@/features/profile/worker-profile';

import { AddDocumentScreen } from '../AddDocumentScreen';
import { DocumentsScreen } from '../DocumentsScreen';
import { checkNewDocument, emptyAddValues, expiryOf } from '../documents';

async function showList(name: DocumentsStateName) {
  const state = documentsStates[name];
  if (state.screen !== 'list') throw new Error(`${name} isn't a list state`);
  const handlers = { onAdd: jest.fn(), onRemove: jest.fn(), onRetry: jest.fn(), onBack: jest.fn() };
  await render(<DocumentsScreen view={state.view} offline={'offline' in state ? (state.offline ?? false) : false} {...handlers} />);
  return handlers;
}

async function showAdd(name: DocumentsStateName) {
  const state = documentsStates[name];
  if (state.screen !== 'add') throw new Error(`${name} isn't an add state`);
  const handlers = { onChange: jest.fn(), onPhoto: jest.fn(), onSend: jest.fn(), onBack: jest.fn(), onOpenSettings: jest.fn() };
  await render(
    <AddDocumentScreen
      kind={state.kind}
      values={state.values}
      problems={'problems' in state ? (state.problems ?? {}) : {}}
      photoProblem={'photoProblem' in state ? state.photoProblem : undefined}
      sending={'sending' in state ? (state.sending ?? false) : false}
      offline={'offline' in state ? (state.offline ?? false) : false}
      error={'error' in state ? state.error : undefined}
      {...handlers}
    />,
  );
  return handlers;
}

describe('the documents screen', () => {
  it('shows each document with its status in words, and "ID verified" once the ID and selfie are approved', async () => {
    await showList('list-verified');
    expect(screen.getByText('Your card shows "ID verified".')).toBeOnTheScreen();
    expect(screen.getByText('Ghana Card')).toBeOnTheScreen();
    expect(screen.getByText('City & Guilds Electrical')).toBeOnTheScreen();
    expect(screen.getAllByText('Approved')).toHaveLength(4);
    expect(screen.getByText('Valid to Jun 2027')).toBeOnTheScreen();
    expect(screen.queryByText('Add your Ghana Card or passport')).toBeNull();
  });

  it("says why a document wasn't accepted, and offers to add it again", async () => {
    const handlers = await showList('list-not-accepted');
    expect(screen.getByText("The selfie doesn't match the photo on your ID.")).toBeOnTheScreen();
    expect(screen.getByText('The certificate is for someone else.')).toBeOnTheScreen();
    expect(screen.getAllByText('Not accepted')).toHaveLength(2);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Add it again' }));
    expect(handlers.onAdd).toHaveBeenCalledWith('selfie');
  });

  it('takes back a waiting document only once the worker confirms', async () => {
    const handlers = await showList('list-waiting');
    const user = userEvent.setup();
    expect(screen.getAllByText('Waiting for review')).toHaveLength(3);
    await user.press(screen.getByTestId('documents-take-back-doc-card'));
    expect(handlers.onRemove).not.toHaveBeenCalled();
    expect(screen.getByText('Take this document back? You can add it again.')).toBeOnTheScreen();
    await user.press(screen.getByTestId('documents-take-back-confirm-doc-card'));
    expect(handlers.onRemove).toHaveBeenCalledWith('doc-card');
  });

  // Regression: ISSUE-005 — a document being taken back hid its spinner, and "Keep it" stayed pressable
  // Found by /qa on 2026-12-02
  // Report: .gstack/qa-reports/run-20261202T173720Z/qa-report-localhost-2026-12-02.md
  it('keeps the take-back row open while the document is taken back, with "Keep it" off', async () => {
    await showList('list-taking-back');
    expect(screen.getByText('Take this document back? You can add it again.')).toBeOnTheScreen();
    expect(screen.getByTestId('documents-take-back-confirm-doc-selfie')).toBeBusy();
    expect(screen.getByTestId('documents-keep-doc-selfie')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Take back Ghana Card' })).toBeEnabled();
  });

  it('says when uploads are closed, with nothing to press', async () => {
    await showList('list-closed');
    expect(screen.getByText("Adding documents isn't open yet.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add a certificate' })).toBeNull();
  });

  it('offline, says so and switches adding off', async () => {
    await showList('list-offline');
    expect(screen.getByText("You're offline. Adding or taking back a document needs signal.")).toBeOnTheScreen();
    expect(screen.getByTestId('documents-add-certificate')).toBeDisabled();
  });

  // Regression: ISSUE-001 — repeated take-back buttons didn't say which document they take back
  // Found by /qa on 2026-12-02
  // Report: .gstack/qa-reports/run-20261202T173720Z/qa-report-localhost-2026-12-02.md
  it('names each take-back for its document, so a screen reader can tell them apart', async () => {
    await showList('list-waiting');
    expect(screen.getByRole('button', { name: 'Take back Ghana Card' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take back NVTI certificate' })).toBeOnTheScreen();
  });

  // Regression: ISSUE-003 — an expired certificate read "Valid to" beside "Expired"
  // Found by /qa on 2026-12-02
  // Report: .gstack/qa-reports/run-20261202T173720Z/qa-report-localhost-2026-12-02.md
  it('says an expired certificate was valid to its month', async () => {
    await showList('list-expired');
    expect(screen.getByText('Was valid to Jun 2026')).toBeOnTheScreen();
    expect(screen.queryByText('Valid to Jun 2026')).toBeNull();
  });

  it('shows an expired certificate, and photos deleted after the retention period', async () => {
    await showList('list-expired');
    expect(screen.getByText('Expired')).toBeOnTheScreen();
    expect(screen.getAllByText('Its photos were deleted after the retention period.')).toHaveLength(2);
  });
});

describe('adding a document', () => {
  it('takes both sides of a Ghana Card', async () => {
    await showAdd('add-id');
    expect(screen.getByText('Front of the card')).toBeOnTheScreen();
    expect(screen.getByText('Back of the card')).toBeOnTheScreen();
  });

  it("takes a passport's photo page alone", async () => {
    await showAdd('add-passport');
    expect(screen.getByText("The passport's photo page")).toBeOnTheScreen();
    expect(screen.queryByText('Back of the card')).toBeNull();
  });

  // Regression: ISSUE-001 — the photo buttons didn't say which side they take
  // Found by /qa on 2026-12-02
  // Report: .gstack/qa-reports/run-20261202T173720Z/qa-report-localhost-2026-12-02.md
  it('names each photo button for its side', async () => {
    await showAdd('add-id');
    expect(screen.getByRole('button', { name: 'Take a photo of the front of the card' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Choose a photo of the back of the card' })).toBeOnTheScreen();
  });

  it('takes the selfie live with the camera, never from the photos (SR-27)', async () => {
    const handlers = await showAdd('add-selfie');
    expect(screen.queryByTestId('documents-add-photos-front')).toBeNull();
    await userEvent.setup().press(screen.getByTestId('documents-add-camera-front'));
    expect(handlers.onPhoto).toHaveBeenCalledWith('front', 'selfie');
  });

  it("names each problem: an other certificate's name, its expiry, a missing photo", async () => {
    await showAdd('add-certificate-problems');
    expect(screen.getByText('Use at least 2 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Enter a month from 1 to 12 and a four-figure year, or leave both empty.')).toBeOnTheScreen();
    // Regression: ISSUE-002 — a one-photo document asked for "each side". Found by /qa on 2026-12-02
    expect(screen.getByText('Add the photo first.')).toBeOnTheScreen();
  });

  it('sends for checking', async () => {
    const handlers = await showAdd('add-id-photos');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Send for checking' }));
    expect(handlers.onSend).toHaveBeenCalled();
  });

  it('offers the settings when the camera is refused', async () => {
    const handlers = await showAdd('add-camera-denied');
    await userEvent.setup().press(screen.getByText('Open phone settings'));
    expect(handlers.onOpenSettings).toHaveBeenCalled();
  });
});

describe("the add flow's rules", () => {
  const now = new Date('2026-12-01T09:00:00Z');

  it('needs a photo of each side, and sends a passport with one', () => {
    expect(checkNewDocument('id', emptyAddValues, now)).toEqual({ ok: false, problems: { photos: true } });
    expect(checkNewDocument('id', { ...emptyAddValues, photos: { front: 'f', back: 'b' } }, now)).toEqual({
      ok: true,
      document: { type: 'ghana_card', label: null, expiresOn: null, photos: { front: 'f', back: 'b' } },
    });
    expect(checkNewDocument('id', { ...emptyAddValues, idType: 'passport', photos: { front: 'f', back: 'b' } }, now)).toEqual({
      ok: true,
      document: { type: 'passport', label: null, expiresOn: null, photos: { front: 'f' } },
    });
  });

  it("needs an other certificate's name, and keeps it trimmed", () => {
    const other = { ...emptyAddValues, certificateType: 'other_cert' as const, photos: { front: 'f' } };
    expect(checkNewDocument('certificate', { ...other, label: ' ' }, now)).toEqual({ ok: false, problems: { label: 'required' } });
    expect(checkNewDocument('certificate', { ...other, label: ' City & Guilds ', month: '6', year: '2028' }, now)).toEqual({
      ok: true,
      document: { type: 'other_cert', label: 'City & Guilds', expiresOn: '2028-06-30', photos: { front: 'f' } },
    });
  });

  it('reads an expiry month as its last valid day, and refuses one that has passed', () => {
    expect(expiryOf('', '', now)).toEqual({ ok: true, day: null });
    expect(expiryOf('12', '2026', now)).toEqual({ ok: true, day: '2026-12-31' });
    expect(expiryOf('11', '2026', now)).toEqual({ ok: false, problem: 'passed' });
    expect(expiryOf('13', '2027', now)).toEqual({ ok: false, problem: 'invalid' });
    expect(expiryOf('6', '', now)).toEqual({ ok: false, problem: 'invalid' });
  });
});

describe('the verify step', () => {
  it('counts as step 3 of 5 while ID uploads are open, and the steps stay four otherwise', async () => {
    expect(stepsFor(false)).toEqual(['about', 'trade', 'availability', 'review']);
    await render(
      <StepsContext.Provider value={stepsFor(true)}>
        <ProfileStepFrame step="verify" mode="build" offline={false} action={{ label: 'Go on', onPress: () => {} }} back={{ label: 'Back', onPress: () => {} }}>
          <Text>Documents</Text>
        </ProfileStepFrame>
      </StepsContext.Provider>,
    );
    expect(screen.getByText('Step 3 of 5')).toBeOnTheScreen();
    expect(screen.getByText('Verify who you are')).toBeOnTheScreen();
  });
});
