import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { projectStates } from '@/dev/fixtures/projects';

import { newProjectValues, rankPlaces, type ProjectFormView } from '../project-form';
import { crewStatus, dayParts, setupFact, type CrewRow } from '../project-setup';
import { ProjectFormScreen } from '../ProjectFormScreen';
import { ProjectSetupScreen } from '../ProjectSetupScreen';
import { ProjectsScreen } from '../ProjectsScreen';

const tabs: TabItem[] = [
  { key: 'projects', label: 'Projects', icon: 'house', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];
const view = (patch: Partial<ProjectFormView> = {}): ProjectFormView => ({
  mode: 'create',
  values: newProjectValues,
  askName: false,
  placeQuery: '',
  placeResults: { status: 'idle' },
  problems: {},
  saving: false,
  ...patch,
});
const row = (status: CrewRow['status']): CrewRow => ({ id: status, name: status, trade: 'mason', pay: { basis: 'daily', pesewas: 7000 }, status });

describe('the project form', () => {
  it('toggles a working day, keeping the week in order', async () => {
    const onChange = jest.fn();
    await render(<ProjectFormScreen view={view()} onChange={onChange} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('checkbox', { name: 'Saturday' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] }));
    await userEvent.setup().press(screen.getByRole('checkbox', { name: 'Monday' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ days: ['tue', 'wed', 'thu', 'fri'] }));
  });

  it('moves the hours by half an hour', async () => {
    const onChange = jest.fn();
    await render(<ProjectFormScreen view={view()} onChange={onChange} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Start earlier' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: '06:30' }));
    await userEvent.setup().press(screen.getByRole('button', { name: 'Finish later' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ end: '16:30' }));
  });

  it('offers the places found and takes the one chosen', async () => {
    const onChange = jest.fn();
    await render(<ProjectFormScreen view={projectStates['form-area-results'].view} onChange={onChange} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Kasoa, Central' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ place: { id: 'kasoa', name: 'Kasoa', region: 'Central' } }));
  });

  it('says when no place matches, and passes the search on', async () => {
    const onPlaceQuery = jest.fn();
    await render(<ProjectFormScreen view={projectStates['form-area-none'].view} onChange={() => {}} onPlaceQuery={onPlaceQuery} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText('No town or area by that name. Try another spelling.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Town or area'), 'Kasoa');
    expect(onPlaceQuery).toHaveBeenLastCalledWith('Kasoa');
  });

  it("asks for the client's name only when the profile has none", async () => {
    const { rerender } = await render(<ProjectFormScreen view={view()} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.queryByLabelText('Your name')).toBeNull();
    await rerender(<ProjectFormScreen view={view({ askName: true })} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByLabelText('Your name')).toBeOnTheScreen();
    expect(screen.getByText('Your crew sees this name.')).toBeOnTheScreen();
  });

  it("shows each field's problem in words", async () => {
    await render(<ProjectFormScreen view={projectStates['form-problems'].view} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText('Give the project a name.')).toBeOnTheScreen();
    expect(screen.getByText("That isn't a GhanaPost GPS code. One looks like GA-543-0125.")).toBeOnTheScreen();
    expect(screen.getByText('Choose at least one working day.')).toBeOnTheScreen();
    expect(screen.getByText('Work must finish after it starts.')).toBeOnTheScreen();
    expect(screen.getByText('Add your name.')).toBeOnTheScreen();
  });

  it('saves from the slab, and waits for signal offline', async () => {
    const onSave = jest.fn();
    const { rerender } = await render(<ProjectFormScreen view={view()} onChange={() => {}} onPlaceQuery={() => {}} onSave={onSave} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    await rerender(<ProjectFormScreen view={view()} offline onChange={() => {}} onPlaceQuery={() => {}} onSave={onSave} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("the project while it's set up", () => {
  it("shows each crew member's status in words", async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-mixed'].view} tabs={tabs} />);
    expect(screen.getByText('Kofi Mensah')).toBeOnTheScreen();
    expect(screen.getByText('Mason · GHS 600 a week')).toBeOnTheScreen();
    expect(screen.getAllByText('Labourer · GHS 60 a day')).toHaveLength(2);
    expect(screen.getByText('Joined')).toBeOnTheScreen();
    expect(screen.getAllByText('Invited')).toHaveLength(2);
    expect(screen.getByText("Something's not right")).toBeOnTheScreen();
    expect(screen.getByText('1 of 4 have joined')).toBeOnTheScreen();
    expect(screen.getByText('You pay this crew outside the app. WorkFlow Pro records the work. It doesn\'t hold or send the money.')).toBeOnTheScreen();
  });

  it('says what it waits for, before the pilot mark and before any crew', async () => {
    const { rerender } = await render(<ProjectSetupScreen view={projectStates['setup-setting-up'].view} tabs={tabs} />);
    expect(screen.getByText('WorkFlow Pro is setting up your project for the pilot')).toBeOnTheScreen();
    expect(screen.queryByText('You pay this crew outside the app. WorkFlow Pro records the work. It doesn\'t hold or send the money.')).toBeNull();
    await rerender(<ProjectSetupScreen view={projectStates['setup-waiting-for-crew'].view} tabs={tabs} />);
    expect(screen.getByText('Waiting for WorkFlow Pro to add your crew')).toBeOnTheScreen();
    expect(screen.getByText('No crew yet. WorkFlow Pro adds the people you work with once it has set up your project for the pilot.')).toBeOnTheScreen();
  });

  it('shows the working days as a range and opens the details to change', async () => {
    const onChangeDetails = jest.fn();
    await render(<ProjectSetupScreen view={projectStates['setup-mixed'].view} tabs={tabs} onChangeDetails={onChangeDetails} />);
    expect(screen.getByText('Mon to Sat')).toBeOnTheScreen();
    expect(screen.getByText('07:00 to 16:00 Ghana time')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('link', { name: 'Change details' }));
    expect(onChangeDetails).toHaveBeenCalledTimes(1);
  });

  it("offers Try again when the project can't load", async () => {
    const onRetry = jest.fn();
    await render(<ProjectSetupScreen view={{ status: 'error' }} tabs={tabs} onRetry={onRetry} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('the Projects tab', () => {
  it('says there is no project yet and offers to make one', async () => {
    const onMake = jest.fn();
    await render(<ProjectsScreen view={{ status: 'ready', projects: [] }} tabs={tabs} onMake={onMake} />);
    expect(screen.getByText('No project yet. Make one with its name, area and working hours.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Make a project' }));
    expect(onMake).toHaveBeenCalledTimes(1);
  });

  it('opens a project from the list', async () => {
    const onOpen = jest.fn();
    await render(<ProjectsScreen view={projectStates['list-several'].view} tabs={tabs} onOpen={onOpen} />);
    expect(screen.getByText('No area chosen')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Shop at Weija' }));
    expect(onOpen).toHaveBeenCalledWith('shop');
  });
});

describe('the rules behind the screens', () => {
  it("reads a crew record's status as the client does", () => {
    const now = new Date('2026-11-20T12:00:00Z');
    expect(crewStatus('sent', '2026-11-30T12:00:00Z', now)).toBe('invited');
    expect(crewStatus('sent', '2026-11-19T12:00:00Z', now)).toBe('ran_out');
    expect(crewStatus('expired', '2026-11-19T12:00:00Z', now)).toBe('ran_out');
    expect(crewStatus('confirmed', '2026-11-19T12:00:00Z', now)).toBe('joined');
    expect(crewStatus('declined', '2026-11-30T12:00:00Z', now)).toBe('something_wrong');
    expect(crewStatus('withdrawn', '2026-11-30T12:00:00Z', now)).toBe('withdrawn');
  });

  it('writes the working days as a range only when they run on', () => {
    expect(dayParts(['mon', 'tue', 'wed', 'thu', 'fri'])).toEqual({ kind: 'range', from: 'mon', to: 'fri' });
    expect(dayParts(['mon', 'wed', 'fri'])).toEqual({ kind: 'list', days: ['mon', 'wed', 'fri'] });
    expect(dayParts(['sat', 'sun'])).toEqual({ kind: 'list', days: ['sat', 'sun'] });
  });

  it("picks the slab's fact from where setup has got to", () => {
    expect(setupFact({ pilot: false, crew: [row('joined')] })).toEqual({ kind: 'setting-up' });
    expect(setupFact({ pilot: true, crew: [row('withdrawn'), row('ran_out')] })).toEqual({ kind: 'waiting-for-crew' });
    expect(setupFact({ pilot: true, crew: [row('invited'), row('something_wrong')] })).toEqual({ kind: 'waiting-to-join' });
    expect(setupFact({ pilot: true, crew: [row('joined'), row('invited'), row('withdrawn')] })).toEqual({ kind: 'joined', joined: 1, total: 2 });
    expect(setupFact({ pilot: true, crew: [row('joined'), row('ran_out')] })).toEqual({ kind: 'all-joined' });
  });

  it('puts exact and leading matches first', () => {
    const places = [
      { id: '3', name: 'Nyanyano Kasoa', region: 'Central' },
      { id: '2', name: 'Kasoa New Town', region: 'Central' },
      { id: '1', name: 'Kasoa', region: 'Central' },
    ];
    expect(rankPlaces(places, 'kasoa').map((p) => p.id)).toEqual(['1', '2', '3']);
  });
});
