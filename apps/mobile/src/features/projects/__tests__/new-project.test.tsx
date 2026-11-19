import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import NewProjectRoute from '@/app/(app)/projects/new';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockPlaces = jest.fn<(pattern: string) => Answer>();
const mockReplace = jest.fn();
let mockFullName: string | null = null;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args),
    from: () => ({
      select: () => ({ ilike: (_column: string, pattern: string) => ({ order: () => ({ limit: () => mockPlaces(pattern) }) }) }),
    }),
  }),
}));
jest.mock('@/features/account/queries', () => ({ useAccount: () => ({ data: { profile: { full_name: mockFullName } } }) }));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '10000000-0000-4000-8000-000000000001' }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: () => {}, canGoBack: () => true, replace: (to: unknown) => mockReplace(to) }),
}));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const save = () => userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));

describe('making a project', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockPlaces.mockReset();
    mockReplace.mockReset();
    mockFullName = null;
  });

  it('asks for what is missing and calls nothing until the form is right', async () => {
    await render(withQueries(<NewProjectRoute />));
    await save();
    expect(await screen.findByText('Give the project a name.')).toBeOnTheScreen();
    expect(screen.getByText('Add your name.')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("makes the project with the form's own id, so a retry after no signal makes no second one", async () => {
    mockRpc
      .mockResolvedValueOnce({ data: null, error: new TypeError('Network request failed') })
      .mockResolvedValueOnce({ data: { id: '10000000-0000-4000-8000-000000000001' }, error: null });
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), '  House at Kasoa ');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Akosua Mensah');
    await save();
    expect(await screen.findByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();

    await save();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/projects/[id]', params: { id: '10000000-0000-4000-8000-000000000001' } }));
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc.mock.calls[0][1]).toEqual(mockRpc.mock.calls[1][1]);
    expect(mockRpc.mock.calls[1]).toEqual([
      'create_project',
      expect.objectContaining({
        p_id: '10000000-0000-4000-8000-000000000001',
        p_name: 'House at Kasoa',
        p_working_days: 31,
        p_working_hours_start: '07:00',
        p_working_hours_end: '16:00',
        p_your_name: 'Akosua Mensah',
      }),
    ]);
  });

  it('shows a refusal in words', async () => {
    mockFullName = 'Akosua Mensah';
    mockRpc.mockResolvedValue({ data: null, error: { code: 'employer_required', message: 'employer_required' } });
    await render(withQueries(<NewProjectRoute />));
    expect(screen.queryByLabelText('Your name')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    await save();
    expect(await screen.findByText('Switch to employer on your account to do this.')).toBeOnTheScreen();
    expect(mockRpc.mock.calls[0][1]).not.toHaveProperty('p_your_name', expect.any(String));
  });

  it('finds the area after a pause in typing, and saves the one chosen', async () => {
    mockFullName = 'Akosua Mensah';
    mockPlaces.mockResolvedValue({ data: [{ id: 'kasoa', name: 'Kasoa', region: 'Central' }], error: null });
    mockRpc.mockResolvedValue({ data: { id: '10000000-0000-4000-8000-000000000001' }, error: null });
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    await fireEvent.changeText(screen.getByLabelText('Town or area'), 'Kaso');
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Kasoa, Central' }));
    expect(mockPlaces).toHaveBeenCalledWith('%Kaso%');
    expect(screen.getByText('Kasoa, Central')).toBeOnTheScreen();
    await save();
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_project', expect.objectContaining({ p_place_id: 'kasoa' })));
  });
});
