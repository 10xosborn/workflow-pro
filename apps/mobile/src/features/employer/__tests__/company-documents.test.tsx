import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import CompanyAddDocumentRoute from '@/app/(app)/employer/documents/add';
import EmployerDocumentsRoute from '@/app/(app)/employer/documents/index';

import {
  canAddOptional,
  canAddRequired,
  checkCompanyDocument,
  emptyCompanyAddValues,
  firstToAdd,
  slotView,
  type CompanyDocument,
  type RequiredSlot,
} from '../company-documents';

// A company's documents (combined slice 1, part 3): where each required one stands, a director's
// ID someone else added shown by its status alone, adding one (photos to the person's own folder
// first, then the row that names the company), taking one back, and an individual employer's own ID
// check. The Supabase client is faked in memory, call by call.

type Row = Record<string, unknown>;

const mockRecorded: Row[] = [];
const mockBack = jest.fn();
const mockPush = jest.fn();
const mockRedirect = jest.fn();
let mockParams: { type?: string } = {};
let mockMemberships: Row[] = [];
let mockOrg: Row | null = null;
let mockDocuments: Row[] = [];
let mockSlots: Row[] = [];
let mockUuid = 0;
let mockPicked = 0;
let mockInsertError: Row | null = null;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Row) => {
      // Reads, not writes: whether ID uploads are open, and the required slots.
      if (name === 'public_settings') return Promise.resolve({ data: [{ key: 'id_uploads_open', value: true }], error: null });
      if (name === 'org_required_documents') return Promise.resolve({ data: mockSlots, error: null });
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
        single: () => Promise.resolve({ data: mockOrg, error: null }),
        maybeSingle: () => Promise.resolve({ data: { name: mockOrg?.name ?? null, verified: false, place: null }, error: null }),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (call.op === 'insert') {
            mockRecorded.push(call);
            return Promise.resolve({ data: null, error: mockInsertError }).then(resolve, reject);
          }
          const data = table === 'org_members' ? mockMemberships : table === 'documents' ? mockDocuments : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://logos.example/${path}` } }),
        upload: (path: string, _bytes: unknown, options: Row) => {
          mockRecorded.push({ upload: bucket, path, contentType: options.contentType, upsert: options.upsert });
          return Promise.resolve({ error: null });
        },
      }),
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'user-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `c0000000-0000-4000-8000-00000000000${++mockUuid}` }));
jest.mock('@/features/documents/document-file', () => ({
  pickDocumentPhoto: (from: string) => Promise.resolve({ status: 'picked', uri: `file:///photo-${from}-${++mockPicked}.jpg` }),
  documentBytes: () => Promise.resolve(new ArrayBuffer(8)),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: () => mockBack(), push: (to: unknown) => mockPush(to), replace: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

function wrap(children: ReactNode) {
  // An endless cache time schedules no clean-up timer, so nothing is left running after a test.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const company: Row = {
  id: 'org-1',
  type: 'company',
  name: 'Mensah Builders Ltd',
  verification_status: 'pending',
  logo_path: null,
  industry: null,
  size: null,
  address_text: null,
  place: null,
  website: null,
  description: null,
  project_types: [],
  registration_number: null,
  tin: null,
};

const documentRow = (id: string, type: string, status: string, extra: Row = {}): Row => ({
  id,
  type,
  label: null,
  status,
  reject_code: null,
  reject_note: null,
  expires_on: null,
  files_deleted_at: null,
  created_at: '2026-12-02T09:00:00+00:00',
  ...extra,
});

beforeEach(() => {
  mockRecorded.length = 0;
  mockBack.mockReset();
  mockPush.mockReset();
  mockRedirect.mockReset();
  mockParams = {};
  mockMemberships = [{ org_id: 'org-1', role: 'owner' }];
  mockOrg = company;
  mockDocuments = [];
  mockSlots = [
    { type: 'business_registration', status: null, document_id: null },
    { type: 'tin_certificate', status: null, document_id: null },
    { type: 'director_id', status: null, document_id: null },
  ];
  mockUuid = 0;
  mockPicked = 0;
  mockInsertError = null;
});

describe('the company documents rules', () => {
  const tin: CompanyDocument = {
    id: 'doc-tin',
    type: 'tin_certificate',
    label: null,
    status: 'pending',
    rejectCode: null,
    rejectNote: null,
    expiresOn: null,
    filesDeleted: false,
    createdAt: '2026-12-02T09:00:00+00:00',
  };

  it('shows a slot as empty, as its document, or by its status when the document is someone else’s', () => {
    expect(slotView({ type: 'business_registration', status: null, documentId: null }, [tin])).toEqual({ kind: 'empty' });
    expect(slotView({ type: 'tin_certificate', status: 'pending', documentId: 'doc-tin' }, [tin])).toEqual({ kind: 'shown', document: tin });
    expect(slotView({ type: 'director_id', status: 'rejected', documentId: null }, [tin])).toEqual({ kind: 'hidden', status: 'rejected' });
  });

  it('opens a required slot while it is empty or not accepted, and one waiting insurance or licence at a time', () => {
    const slot = (status: RequiredSlot['status']): RequiredSlot => ({ type: 'tin_certificate', status, documentId: null });
    expect([null, 'rejected', 'pending', 'approved'].map((status) => canAddRequired(slot(status as RequiredSlot['status'])))).toEqual([true, true, false, false]);
    expect(firstToAdd([{ ...slot('approved'), type: 'business_registration' }, slot('pending'), { type: 'director_id', status: 'rejected', documentId: null }])).toBe('director_id');
    expect(firstToAdd([slot('approved')])).toBeNull();
    const insurance = { ...tin, id: 'doc-ins', type: 'insurance' as const };
    expect(canAddOptional([insurance], 'insurance')).toBe(false);
    expect(canAddOptional([insurance], 'licence')).toBe(true);
    expect(canAddOptional([{ ...insurance, status: 'approved' }], 'insurance')).toBe(true);
  });

  it("takes both sides of a director's Ghana Card, a passport's photo page alone, and insurance's expiry", () => {
    const now = new Date('2026-12-03T10:00:00Z');
    const photos = { front: 'file:///front.jpg' };
    expect(checkCompanyDocument('director_id', { ...emptyCompanyAddValues, photos }, now)).toEqual({ ok: false, problems: { photos: true } });
    expect(checkCompanyDocument('director_id', { ...emptyCompanyAddValues, idType: 'passport', photos: { ...photos, back: 'file:///back.jpg' } }, now)).toEqual({
      ok: true,
      document: { type: 'director_id', expiresOn: null, photos },
    });
    expect(checkCompanyDocument('insurance', { ...emptyCompanyAddValues, month: '11', year: '2026', photos }, now)).toEqual({ ok: false, problems: { expiry: 'passed' } });
    expect(checkCompanyDocument('insurance', { ...emptyCompanyAddValues, month: '13', year: '2027', photos: {} }, now)).toEqual({
      ok: false,
      problems: { photos: true, expiry: 'invalid' },
    });
    expect(checkCompanyDocument('licence', { ...emptyCompanyAddValues, month: '2', year: '2028', photos }, now)).toEqual({
      ok: true,
      document: { type: 'licence', expiresOn: '2028-02-29', photos },
    });
    // The registration takes no expiry, whatever was typed.
    expect(checkCompanyDocument('business_registration', { ...emptyCompanyAddValues, month: 'x', photos }, now)).toEqual({
      ok: true,
      document: { type: 'business_registration', expiresOn: null, photos },
    });
  });
});

describe("a company's documents", () => {
  beforeEach(() => {
    mockDocuments = [documentRow('doc-tin', 'tin_certificate', 'pending')];
    mockSlots = [
      { type: 'business_registration', status: null, document_id: null },
      { type: 'tin_certificate', status: 'pending', document_id: 'doc-tin' },
      { type: 'director_id', status: 'pending', document_id: null },
    ];
  });

  it("shows where each required one stands, and a director's ID someone else added by its status alone", async () => {
    await render(wrap(<EmployerDocumentsRoute />));
    expect(await screen.findByText(/Kraphtsmen is checking your documents/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add the registration certificate' })).toBeOnTheScreen();
    expect(screen.getByText('TIN certificate')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take back TIN certificate' })).toBeOnTheScreen();
    expect(screen.getByText("Director's ID")).toBeOnTheScreen();
    expect(screen.getByText("Someone else on your team added it. Only they and Kraphtsmen's team can see it.")).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: "Take back Director's ID" })).toBeNull();
    expect(screen.getByText(/None yet\. Add them if your company has them/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Add the registration certificate' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/employer/documents/add', params: { type: 'business_registration' } });
  });

  it('takes back one still waiting', async () => {
    await render(wrap(<EmployerDocumentsRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Take back TIN certificate' }));
    await user.press(screen.getByTestId('documents-take-back-confirm-doc-tin'));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'remove_document', args: { p_id: 'doc-tin' } }));
  });

  it("offers another director's ID once the one someone else added wasn't accepted, and insurance and a licence", async () => {
    mockSlots = [...mockSlots.slice(0, 2), { type: 'director_id', status: 'rejected', document_id: null }];
    await render(wrap(<EmployerDocumentsRoute />));
    const user = userEvent.setup();
    expect(await screen.findByText('Not accepted')).toBeOnTheScreen();
    await user.press(screen.getByTestId('company-documents-add-director_id'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/employer/documents/add', params: { type: 'director_id' } });
    await user.press(screen.getByRole('button', { name: 'Add a licence' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/employer/documents/add', params: { type: 'licence' } });
  });

  it("isn't a hiring manager's to open", async () => {
    mockMemberships = [{ org_id: 'org-1', role: 'hiring_manager' }];
    await render(wrap(<EmployerDocumentsRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/account'));
  });

  it("shows an individual employer their own ID and selfie, without certificates", async () => {
    mockOrg = { ...company, type: 'individual', name: null, verification_status: 'unverified' };
    mockDocuments = [];
    await render(wrap(<EmployerDocumentsRoute />));
    expect(await screen.findByText('Your ID and a selfie together verify you as an employer.')).toBeOnTheScreen();
    expect(screen.queryByText('Certificates')).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Add your Ghana Card or passport' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/profile/documents/add', params: { kind: 'id' } });
  });
});

describe('adding a company document', () => {
  it("sends the photo to the person's own folder first, then the row that names the company", async () => {
    mockParams = { type: 'tin_certificate' };
    await render(wrap(<CompanyAddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const front = 'user-1/c0000000-0000-4000-8000-000000000001.jpg';
    expect(mockRecorded).toEqual([
      { upload: 'documents', path: front, contentType: 'image/jpeg', upsert: false },
      { table: 'documents', op: 'insert', payload: { org_id: 'org-1', type: 'tin_certificate', expires_on: null, front_path: front, back_path: null } },
    ]);
  });

  it("asks for both sides of a director's Ghana Card before sending anything", async () => {
    mockParams = { type: 'director_id' };
    await render(wrap(<CompanyAddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    expect(await screen.findByText('Add a photo of each side first.')).toBeOnTheScreen();
    expect(mockRecorded).toEqual([]);
  });

  it("sends insurance with the last day of its expiry month, and says so when it has passed", async () => {
    mockParams = { type: 'insurance' };
    await render(wrap(<CompanyAddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await fireEvent.changeText(screen.getByTestId('company-documents-add-month'), '1');
    await fireEvent.changeText(screen.getByTestId('company-documents-add-year'), '2020');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    expect(await screen.findByText('That document has already expired.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('company-documents-add-year'), '2099');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockRecorded).toContainEqual(expect.objectContaining({ op: 'insert', payload: expect.objectContaining({ type: 'insurance', expires_on: '2099-01-31' }) }));
  });

  // Two admins adding the same type at once: the database makes the second wait, then refuses it in
  // words (the owner's request of 3 Dec 2026), and the screen says so and stays open.
  it('says when the same type was just added by someone else on the team', async () => {
    mockParams = { type: 'tin_certificate' };
    mockInsertError = { code: 'document_pending', message: 'document_pending' };
    await render(wrap(<CompanyAddDocumentRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('documents-add-camera-front'));
    await screen.findByTestId('documents-add-photo-front');
    await user.press(screen.getByRole('button', { name: 'Send for checking' }));
    expect(await screen.findByText('One of these is already waiting for review.')).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('sends anything but a company document back to the list', async () => {
    mockParams = { type: 'selfie' };
    await render(wrap(<CompanyAddDocumentRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/employer/documents'));
  });
});
