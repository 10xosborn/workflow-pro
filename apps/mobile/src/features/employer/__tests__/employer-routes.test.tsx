import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import EmployerProfileRoute from '@/app/(app)/employer/profile';
import EmployerSetupRoute from '@/app/(app)/employer/setup';

import { logoResize } from '../logo';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockMemberships: { org_id: string; role: string }[] = [];
let mockOrg: Record<string, unknown> | null = null;
let mockFrom = 'setup';
const mockUploads: { bucket: string; path: string; contentType: unknown }[] = [];
let mockPick: () => Promise<{ status: string; uri?: string }> = () => Promise.resolve({ status: 'picked', uri: 'file:///logo.png' });

const company = {
  id: 'org-1',
  type: 'company',
  name: 'Mensah Builders Ltd',
  verification_status: 'unverified',
  logo_path: null,
  industry: 'Building',
  size: 'eleven_to_fifty',
  address_text: '12 Ring Road, Kasoa',
  place: { id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' },
  website: 'https://mensahbuilders.com',
  description: 'Houses and shops around Kasoa.',
  project_types: ['houses'],
  registration_number: 'CS123456789',
  tin: 'C0012345678',
};

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => ({
      select: () => {
        if (table === 'org_members') return { eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: mockMemberships, error: null }) }) }) };
        if (table === 'organizations') return { eq: () => ({ single: () => Promise.resolve({ data: mockOrg, error: null }) }) };
        return { eq: () => ({ maybeSingle: () => Promise.resolve({ data: { name: mockOrg?.name ?? null, verified: false, place: null }, error: null }) }) };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://logos.example/${path}` } }),
        upload: (path: string, _bytes: unknown, options: { contentType?: string }) => {
          mockUploads.push({ bucket, path, contentType: options.contentType });
          return Promise.resolve({ error: null });
        },
      }),
    },
    rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args),
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'user-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c0000000-0000-4000-8000-000000000001' }));
jest.mock('@/features/employer/logo-file', () => ({ pickLogo: () => mockPick(), logoBytes: () => Promise.resolve(new ArrayBuffer(8)) }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ from: mockFrom }),
  useRouter: () => ({ replace: (to: unknown) => mockReplace(to), back: () => mockBack(), canGoBack: () => true }),
  Redirect: () => null,
}));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockRpc.mockReset();
  mockReplace.mockReset();
  mockBack.mockReset();
  mockMemberships = [];
  mockOrg = null;
  mockFrom = 'setup';
  mockUploads.length = 0;
  mockPick = () => Promise.resolve({ status: 'picked', uri: 'file:///logo.png' });
});

describe('setting up as an employer', () => {
  it("asks for a company's name before sending anything", async () => {
    await render(withQueries(<EmployerSetupRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('radio', { name: /A company/ }));
    await user.press(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText("Add the company's name.")).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('sets up a company with its name, then opens the profile', async () => {
    mockRpc.mockResolvedValue({ data: { id: 'org-1' }, error: null });
    await render(withQueries(<EmployerSetupRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('radio', { name: /A company/ }));
    await fireEvent.changeText(screen.getByLabelText('Name, as registered'), '  Mensah Builders Ltd ');
    await user.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/employer/profile', params: { from: 'setup' } }));
    expect(mockRpc).toHaveBeenCalledWith('set_up_organization', { p_type: 'company', p_name: 'Mensah Builders Ltd' });
  });

  it('opens chosen when a first project already made an individual organisation', async () => {
    mockMemberships = [{ org_id: 'org-2', role: 'owner' }];
    mockOrg = { ...company, id: 'org-2', type: 'individual', name: null };
    mockRpc.mockResolvedValue({ data: { id: 'org-2' }, error: null });
    await render(withQueries(<EmployerSetupRoute />));
    await waitFor(() => expect(screen.getByRole('radio', { name: /Just me/ })).toBeChecked());
    await userEvent.setup().press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_up_organization', { p_type: 'individual', p_name: undefined }));
  });

  it('shows a refusal in words', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'organization_locked', message: 'organization_locked' } });
    mockMemberships = [{ org_id: 'org-1', role: 'owner' }];
    mockOrg = { ...company, verification_status: 'pending' };
    await render(withQueries(<EmployerSetupRoute />));
    await waitFor(() => expect(screen.getByRole('radio', { name: /A company/ })).toBeChecked());
    await userEvent.setup().press(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText("This can't change while your documents are being checked or once you're verified. Contact Kraphtsmen to correct it.")).toBeOnTheScreen();
  });
});

describe("the employer's profile", () => {
  beforeEach(() => {
    mockMemberships = [{ org_id: 'org-1', role: 'owner' }];
    mockOrg = company;
    mockFrom = 'account';
  });

  it("opens with the company as it is, saves a change with update_organization, and goes back", async () => {
    mockRpc.mockResolvedValue({ data: { id: 'org-1' }, error: null });
    await render(withQueries(<EmployerProfileRoute />));
    const industry = await screen.findByLabelText('Line of work');
    expect(industry.props.value).toBe('Building');
    await fireEvent.changeText(industry, 'Roofing');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith(
      'update_organization',
      expect.objectContaining({
        p_org_id: 'org-1',
        p_name: 'Mensah Builders Ltd',
        p_industry: 'Roofing',
        p_size: 'eleven_to_fifty',
        p_place_id: 'kasoa',
        p_website: 'https://mensahbuilders.com',
        p_project_types: ['houses'],
        p_registration_number: 'CS123456789',
        p_tin: 'C0012345678',
      }),
    );
  });

  it("shows a field's problem and sends nothing", async () => {
    await render(withQueries(<EmployerProfileRoute />));
    await fireEvent.changeText(await screen.findByLabelText('TIN'), 'C123');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('A TIN is a letter and 10 digits, such as C0012345678.')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalledWith('update_organization', expect.anything());
  });

  it('locks the name and numbers while the documents are checked', async () => {
    mockOrg = { ...company, verification_status: 'pending' };
    await render(withQueries(<EmployerProfileRoute />));
    expect((await screen.findByLabelText('Name, as registered')).props.editable).toBe(false);
    expect(screen.getByLabelText('TIN').props.editable).toBe(false);
    expect(screen.getByText("The name and numbers can't change while your documents are being checked.")).toBeOnTheScreen();
  });

  it("puts a chosen logo in the company's folder, then names it, at once", async () => {
    mockRpc.mockResolvedValue({ data: { id: 'org-1' }, error: null });
    await render(withQueries(<EmployerProfileRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Choose a logo' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_organization_logo', { p_org_id: 'org-1', p_path: 'org-1/c0000000-0000-4000-8000-000000000001.png' }));
    expect(mockUploads).toEqual([{ bucket: 'logos', path: 'org-1/c0000000-0000-4000-8000-000000000001.png', contentType: 'image/png' }]);
    expect(mockRpc).not.toHaveBeenCalledWith('update_organization', expect.anything());
  });

  it('removes the logo, and says so when a picture is unreadable', async () => {
    mockOrg = { ...company, logo_path: 'org-1/logo.png' };
    mockRpc.mockResolvedValue({ data: { id: 'org-1' }, error: null });
    await render(withQueries(<EmployerProfileRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('link', { name: 'Remove the logo' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_organization_logo', { p_org_id: 'org-1', p_path: null }));
    mockPick = () => Promise.reject(new Error('unreadable'));
    await user.press(screen.getByRole('button', { name: 'Change the logo' }));
    expect(await screen.findByText("That picture couldn't be read. Try another.")).toBeOnTheScreen();
    expect(mockUploads).toEqual([]);
  });

  it('keeps a logo whole and at most 400 pixels on its long side', () => {
    expect(logoResize(1200, 600)).toEqual({ width: 400, height: 200 });
    expect(logoResize(300, 400)).toBeNull();
    expect(logoResize(4000, 3)).toEqual({ width: 400, height: 1 });
  });

  it("asks an individual only for their town and a few words", async () => {
    mockOrg = { ...company, type: 'individual', name: null, industry: null, size: null, address_text: null, website: null, project_types: [], registration_number: null, tin: null };
    mockFrom = 'setup';
    mockRpc.mockResolvedValue({ data: { id: 'org-1' }, error: null });
    await render(withQueries(<EmployerProfileRoute />));
    expect(await screen.findByText('About you')).toBeOnTheScreen();
    expect(screen.queryByLabelText('TIN')).toBeNull();
    expect(screen.queryByLabelText('Line of work')).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account'));
    expect(mockRpc).toHaveBeenCalledWith('update_organization', expect.objectContaining({ p_org_id: 'org-1', p_place_id: 'kasoa', p_tin: null }));
  });
});
