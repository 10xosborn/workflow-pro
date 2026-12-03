import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import EditProjectRoute from '@/app/(app)/projects/[id]/edit';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockBack = jest.fn();

// The project as the database holds it, and its crew through project_crew().
const project = {
  id: 'house',
  name: 'House at Kasoa',
  address_text: 'Behind the Methodist school',
  ghanapost_gps: 'CG-0397-5028',
  working_days: 63,
  working_hours_start: '07:00:00',
  working_hours_end: '16:00:00',
  end_date: '2027-03-31',
  is_pilot: true,
  place_id: 'kasoa',
  place: { name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' },
};

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: project, error: null }) }) }) }),
    rpc: (name: string, args: Record<string, unknown>) => (name === 'project_crew' ? Promise.resolve({ data: [], error: null }) : mockRpc(name, args)),
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'house' }),
  useRouter: () => ({ back: () => mockBack(), canGoBack: () => true, replace: () => {} }),
}));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('changing a project', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockBack.mockReset();
  });

  it('opens with the project as it is, saves the change with update_project_v2, keeping its end date, and goes back', async () => {
    mockRpc.mockResolvedValue({ data: { id: 'house' }, error: null });
    await render(withQueries(<EditProjectRoute />));
    const name = await screen.findByLabelText('Project name');
    expect(name.props.value).toBe('House at Kasoa');
    expect(screen.getByTestId('project-end-date')).toHaveTextContent('Ends Wed 31 Mar 2027');

    await fireEvent.changeText(name, 'House at Kasoa, phase 2');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith(
      'update_project_v2',
      expect.objectContaining({
        p_id: 'house',
        p_name: 'House at Kasoa, phase 2',
        p_place_id: 'kasoa',
        p_address_text: 'Behind the Methodist school',
        p_ghanapost_gps: 'CG-0397-5028',
        p_working_days: 63,
        p_working_hours_start: '07:00',
        p_working_hours_end: '16:00',
        p_end_date: '2027-03-31',
      }),
    );
  });

  // update_project_v2 always carries the end date, so removing it is a change the server sees.
  it('removes the end date', async () => {
    mockRpc.mockResolvedValue({ data: { id: 'house' }, error: null });
    await render(withQueries(<EditProjectRoute />));
    await screen.findByLabelText('Project name');
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Remove the end date' }));
    expect(screen.getByRole('link', { name: 'Add an end date' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith('update_project_v2', expect.objectContaining({ p_id: 'house', p_end_date: null }));
  });

  it('shows a refusal in words and stays on the form', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'project_closed', message: 'project_closed' } });
    await render(withQueries(<EditProjectRoute />));
    await screen.findByLabelText('Project name');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText("This project is closed, so it can't be changed.")).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
