import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import AddDocumentRoute from '@/app/(app)/profile/documents/add';
import DocumentsRoute from '@/app/(app)/profile/documents/index';

// The documents routes' wiring (slice 1.3, step 5; the /review of 2 Dec 2026): each photo goes up
// to the worker's own folder first, then the row that names them; taking a document back reaches
// the database; and a refusal stays on the screen in words. The Supabase client is faked in
// memory, call by call.

type Row = Record<string, unknown>;

const mockRecorded: Row[] = [];
const mockBack = jest.fn();
let mockParams: { kind?: string } = {};
let mockOpen = true;
let mockDocuments: Row[] = [];
let mockInsertError: Row | null = null;
let mockUuid = 0;
let mockPicked = 0;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Row) => {
      // A read, not a write: whether ID uploads are open.
      if (name === 'public_settings') return Promise.resolve({ data: [{ key: 'id_uploads_open', value: mockOpen }], error: null });
      mockRecorded.push({ rpc: name, args });
      return Promise.resolve({ data: null, error: null });
    },
    from: (table: string) => {
      const call: Row = { table, op: 'select' };
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        insert: (payload: unknown) => Object.assign(call, { op: 'insert', payload }) && builder,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (call.op === 'select') return Promise.resolve({ data: table === 'documents' ? mockDocuments : null, error: null }).then(resolve, reject);
          mockRecorded.push(call);
          return Promise.resolve({ data: null, error: mockInsertError }).then(resolve, reject);
        },
      };
      return builder;
    },
    storage: {
      from: (bucket: string) => ({
        upload: (path: string, _bytes: unknown, options: Row) => {
          mockRecorded.push({ upload: bucket, path, contentType: options.contentType, upsert: options.upsert });
          return Promise.resolve({ error: null });
        },
      }),
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `c0000000-0000-4000-8000-00000000000${++mockUuid}` }));
jest.mock('@/features/documents/document-file', () => ({
  pickDocumentPhoto: (from: string) => Promise.resolve({ status: 'picked', uri: `file:///photo-${from}-${++mockPicked}.jpg` }),
  documentBytes: () => Promise.resolve(new ArrayBuffer(8)),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: () => mockBack(), push: () => {}, replace: () => {} }),
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));

function wrap(children: ReactNode) {
  // An endless cache time schedules no clean-up timer, so nothing is left running after a test.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const pending = (id: string, type: string): Row => ({
  id,
  type,
  label: null,
  status: 'pending',
  reject_code: null,
  reject_note: null,
  expires_on: null,
  files_deleted_at: null,
  created_at: '2026-12-01T09:00:00+00:00',
});

beforeEach(() => {
  mockRecorded.length = 0;
  mockBack.mockReset();
  mockParams = {};
  mockOpen = true;
  mockDocuments = [];
  mockInsertError = null;
  mockUuid = 0;
  mockPicked = 0;
});

describe('adding a document', () => {
  it("sends a Ghana Card's two photos to the worker's own folder first, then the row that names them", async () => {
    mockParams = { kind: 'id' };
    await render(wrap(<AddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(screen.getByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByTestId('documents-add-camera-back'));
    await screen.findByTestId('documents-add-photo-back');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const front = 'worker-1/c0000000-0000-4000-8000-000000000001.jpg';
    const back = 'worker-1/c0000000-0000-4000-8000-000000000002.jpg';
    expect(mockRecorded).toEqual([
      { upload: 'documents', path: front, contentType: 'image/jpeg', upsert: false },
      { upload: 'documents', path: back, contentType: 'image/jpeg', upsert: false },
      {
        table: 'documents',
        op: 'insert',
        payload: { owner_profile_id: 'worker-1', type: 'ghana_card', label: null, expires_on: null, front_path: front, back_path: back },
      },
    ]);
  });

  it("sends a passport's photo page alone", async () => {
    mockParams = { kind: 'id' };
    await render(wrap(<AddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(screen.getByTestId('documents-add-type-passport'));
    await user.press(screen.getByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockRecorded.filter((entry) => 'upload' in entry)).toHaveLength(1);
    expect(mockRecorded).toContainEqual({
      table: 'documents',
      op: 'insert',
      payload: {
        owner_profile_id: 'worker-1',
        type: 'passport',
        label: null,
        expires_on: null,
        front_path: 'worker-1/c0000000-0000-4000-8000-000000000001.jpg',
        back_path: null,
      },
    });
  });

  it('stays on the screen, in words, when the database refuses the document', async () => {
    mockParams = { kind: 'selfie' };
    mockInsertError = { code: 'document_pending', message: 'document_pending', details: '' };
    await render(wrap(<AddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(screen.getByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    expect(await screen.findByText('One of these is already waiting for review.')).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe('the documents list', () => {
  it('takes a waiting document back through the database', async () => {
    mockDocuments = [pending('doc-card', 'ghana_card')];
    await render(wrap(<DocumentsRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('documents-take-back-doc-card'));
    await user.press(screen.getByTestId('documents-take-back-confirm-doc-card'));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'remove_document', args: { p_id: 'doc-card' } }));
  });

  // Regression: closing uploads after they opened hid the worker's documents and their statuses.
  // Found by /review on 2026-12-02
  it('still shows existing documents, with nothing to add, when uploads are closed', async () => {
    mockOpen = false;
    mockDocuments = [pending('doc-card', 'ghana_card')];
    await render(wrap(<DocumentsRoute />));
    expect(await screen.findByText('Waiting for review')).toBeOnTheScreen();
    expect(screen.getByText("Adding documents isn't open yet.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add a certificate' })).toBeNull();
    expect(screen.queryByTestId('documents-take-back-doc-card')).toBeNull();
  });
});
