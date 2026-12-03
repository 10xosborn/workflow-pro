import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { projectStates } from '@/dev/fixtures/projects';

import { newProjectValues, problemsAfterChange, type ProjectFormView } from '../project-form';
import { setupFact, type CrewRow } from '../project-setup';
import { ProjectFormScreen } from '../ProjectFormScreen';
import { ProjectSetupScreen } from '../ProjectSetupScreen';
import { ProjectsScreen } from '../ProjectsScreen';

const tabs: TabItem[] = [
  { key: 'projects', label: 'Projects', icon: 'house', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];
// Lagos keeps one hour ahead of Ghana all year, so the hours line doesn't move with the date.
const view = (patch: Partial<ProjectFormView> = {}): ProjectFormView => ({
  mode: 'create',
  values: newProjectValues,
  askName: false,
  placeQuery: '',
  placeResults: { status: 'idle' },
  problems: {},
  saving: false,
  viewerZone: 'Africa/Lagos',
  endRange: { first: '2026-11-23', last: '2031-11-23' },
  ...patch,
});
const row = (status: CrewRow['status'], superseded = false): CrewRow => ({ id: status, name: status, trade: 'mason', pay: { basis: 'daily', pesewas: 7000 }, status, superseded });
const savedAtLine = "You're offline. Showing what was saved at 07:40.";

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

  it("says the hours are Ghana time, with the viewer's own clock beside them when it differs", async () => {
    const { rerender } = await render(<ProjectFormScreen view={view()} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText("Hours are Ghana time. That's 08:00 to 17:00 in Lagos today.")).toBeOnTheScreen();
    await rerender(<ProjectFormScreen view={view({ viewerZone: 'Africa/Accra' })} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText('Hours are Ghana time.')).toBeOnTheScreen();
  });

  it('offers the places found, each with its district, and takes the one chosen', async () => {
    const onChange = jest.fn();
    await render(<ProjectFormScreen view={projectStates['form-area-results'].view} onChange={onChange} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    // Two towns called Nkaso in the Western region, told apart by their districts.
    expect(screen.getByRole('button', { name: 'Nkaso, Prestea-Huni Valley, Western' })).toBeOnTheScreen();
    expect(screen.getByText('Wassa Amenfi East, Western')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Kasoa, Awutu Senya East Municipal, Central' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ place: { id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' } }),
    );
  });

  it('names a place without a district by its region alone', async () => {
    await render(<ProjectFormScreen view={projectStates['form-area-no-district'].view} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByRole('button', { name: 'Ada, Greater Accra' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ada, Gomoa West, Central' })).toBeOnTheScreen();
  });

  it('shows the area chosen with its district', async () => {
    await render(<ProjectFormScreen view={projectStates['form-filled'].view} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText('Kasoa, Awutu Senya East Municipal, Central')).toBeOnTheScreen();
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

  it('says how long each field can be, in characters, and which characters it takes', async () => {
    const { rerender } = await render(
      <ProjectFormScreen view={projectStates['form-problems-long'].view} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />,
    );
    expect(screen.getByText('Use up to 80 characters for the name.')).toBeOnTheScreen();
    expect(screen.getByText('Use up to 200 characters for the directions.')).toBeOnTheScreen();
    expect(screen.getByText('Use up to 100 characters for your name.')).toBeOnTheScreen();

    await rerender(
      <ProjectFormScreen view={projectStates['form-problems-hidden-character'].view} onChange={() => {}} onPlaceQuery={() => {}} onSave={() => {}} onBack={() => {}} />,
    );
    expect(screen.getByText('Use only letters, numbers, spaces and punctuation. Retype the name if you pasted it.')).toBeOnTheScreen();
    expect(screen.getByText('Use only letters, numbers, spaces and punctuation. Retype the directions if you pasted them.')).toBeOnTheScreen();
    expect(screen.getByText('Use only letters, numbers, spaces and punctuation. Retype your name if you pasted it.')).toBeOnTheScreen();
  });

  it('saves from the slab, and waits for signal offline', async () => {
    const onSave = jest.fn();
    const { rerender } = await render(<ProjectFormScreen view={view()} onChange={() => {}} onPlaceQuery={() => {}} onSave={onSave} onBack={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    await rerender(<ProjectFormScreen view={view()} offline onChange={() => {}} onPlaceQuery={() => {}} onSave={onSave} onBack={() => {}} />);
    expect(screen.getByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe("the project while it's set up", () => {
  it("shows each crew member's status in words, and their pay as money", async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-mixed'].view} tabs={tabs} />);
    expect(screen.getByText('Kofi Mensah')).toBeOnTheScreen();
    expect(screen.getByText('Mason')).toBeOnTheScreen();
    expect(screen.getByLabelText('GHS 600 a week')).toBeOnTheScreen();
    expect(screen.getAllByText('Labourer')).toHaveLength(2);
    expect(screen.getAllByLabelText('GHS 60 a day')).toHaveLength(2);
    expect(screen.getByText('Joined')).toBeOnTheScreen();
    expect(screen.getAllByText('Invited')).toHaveLength(2);
    expect(screen.getByText("Something's not right")).toBeOnTheScreen();
    expect(screen.getByText('1 of 4 have joined')).toBeOnTheScreen();
    expect(screen.getByText('You pay this crew outside the app. Kraphtsmen records the work. It doesn\'t hold or send the money.')).toBeOnTheScreen();
  });

  it('says what it waits for, before the pilot mark and before any crew', async () => {
    const { rerender } = await render(<ProjectSetupScreen view={projectStates['setup-setting-up'].view} tabs={tabs} />);
    expect(screen.getByText('Kraphtsmen is setting up your project')).toBeOnTheScreen();
    expect(screen.queryByText('You pay this crew outside the app. Kraphtsmen records the work. It doesn\'t hold or send the money.')).toBeNull();
    await rerender(<ProjectSetupScreen view={projectStates['setup-waiting-for-crew'].view} tabs={tabs} />);
    expect(screen.getByText('Waiting for Kraphtsmen to add your crew')).toBeOnTheScreen();
    expect(screen.getByText('No crew yet. Kraphtsmen adds the people you work with once it has set up your project.')).toBeOnTheScreen();
  });

  it('counts someone recorded again once, so the whole crew can have joined', async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-recorded-again'].view} tabs={tabs} />);
    expect(screen.getByText('Your whole crew has joined')).toBeOnTheScreen();
    expect(screen.getByText("Something's not right")).toBeOnTheScreen();
    expect(screen.getByText('Recorded again below')).toBeOnTheScreen();
    expect(screen.getAllByText('Yaw Boateng')).toHaveLength(2);
  });

  it('says when work has ended, and leaves it out of the count', async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-work-ended'].view} tabs={tabs} />);
    expect(screen.getByText('Work ended')).toBeOnTheScreen();
    expect(screen.getByText('Your whole crew has joined')).toBeOnTheScreen();
  });

  it('shows the area with its district, the working days as a range, and opens the details to change', async () => {
    const onChangeDetails = jest.fn();
    await render(<ProjectSetupScreen view={projectStates['setup-mixed'].view} tabs={tabs} onChangeDetails={onChangeDetails} />);
    expect(screen.getByText('Kasoa, Awutu Senya East Municipal, Central')).toBeOnTheScreen();
    expect(screen.getByText('Mon to Sat')).toBeOnTheScreen();
    expect(screen.getByText('07:00 to 16:00 Ghana time')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('link', { name: 'Change details' }));
    expect(onChangeDetails).toHaveBeenCalledTimes(1);
  });

  it('names an area without a district by its region alone', async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-no-district'].view} tabs={tabs} />);
    expect(screen.getByText('Ada, Greater Accra')).toBeOnTheScreen();
  });

  it('offline, keeps the saved project readable, says when it was saved, and holds changes', async () => {
    await render(<ProjectSetupScreen view={projectStates['setup-offline'].view} tabs={tabs} offline onChangeDetails={() => {}} />);
    expect(screen.getByText(savedAtLine)).toBeOnTheScreen();
    expect(screen.getByText('Kofi Mensah')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Change details' })).toBeNull();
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
    expect(screen.getByText('Kasoa, Awutu Senya East Municipal, Central')).toBeOnTheScreen();
    expect(screen.getByText('Ada, Greater Accra')).toBeOnTheScreen();
    expect(screen.getByText('No area chosen')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Shop at Ada' }));
    expect(onOpen).toHaveBeenCalledWith('shop');
  });

  it('offline, keeps the saved list readable, says when it was saved, and holds making one', async () => {
    const onMake = jest.fn();
    await render(<ProjectsScreen view={projectStates['list-offline'].view} tabs={tabs} offline onMake={onMake} />);
    expect(screen.getByText(savedAtLine)).toBeOnTheScreen();
    expect(screen.getByText('House at Kasoa')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Make a project' }));
    expect(onMake).not.toHaveBeenCalled();
  });

  it("offline with nothing saved, says it needs signal", async () => {
    await render(<ProjectsScreen view={{ status: 'loading' }} tabs={tabs} offline />);
    expect(screen.getByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
  });
});

// A crew record's status and the run of working days are @workflow-pro/shared's, tested there.
describe('the rules behind the screens', () => {
  it("picks the slab's fact from where setup has got to", () => {
    expect(setupFact({ pilot: false, crew: [row('joined')] })).toEqual({ kind: 'setting-up' });
    expect(setupFact({ pilot: true, crew: [row('withdrawn'), row('ran_out')] })).toEqual({ kind: 'waiting-for-crew' });
    expect(setupFact({ pilot: true, crew: [row('invited'), row('something_wrong')] })).toEqual({ kind: 'waiting-to-join' });
    expect(setupFact({ pilot: true, crew: [row('joined'), row('invited'), row('withdrawn')] })).toEqual({ kind: 'joined', joined: 1, total: 2 });
    expect(setupFact({ pilot: true, crew: [row('joined'), row('ran_out')] })).toEqual({ kind: 'all-joined' });
  });

  it('counts each person once: a record made again later, and work that ended, are left out', () => {
    expect(setupFact({ pilot: true, crew: [row('something_wrong', true), row('joined')] })).toEqual({ kind: 'all-joined' });
    expect(setupFact({ pilot: true, crew: [row('ended'), row('joined'), row('invited')] })).toEqual({ kind: 'joined', joined: 1, total: 2 });
    expect(setupFact({ pilot: true, crew: [row('ended')] })).toEqual({ kind: 'waiting-for-crew' });
  });

  it("clears only the changed field's problem, and a change to either time clears the hours'", () => {
    const problems = { name: 'empty', days: 'none_chosen', hours: 'end_before_start', yourName: 'empty' } as const;
    const before = { ...newProjectValues, days: [], start: '16:00', end: '07:00' };
    expect(problemsAfterChange(problems, before, { ...before, name: 'House at Kasoa' })).toEqual({ days: 'none_chosen', hours: 'end_before_start', yourName: 'empty' });
    expect(problemsAfterChange(problems, before, { ...before, start: '06:30' })).toEqual({ name: 'empty', days: 'none_chosen', yourName: 'empty' });
    expect(problemsAfterChange(problems, before, { ...before, end: '16:30' })).toEqual({ name: 'empty', days: 'none_chosen', yourName: 'empty' });
    expect(problemsAfterChange(problems, before, { ...before, days: ['mon'] })).toEqual({ name: 'empty', hours: 'end_before_start', yourName: 'empty' });
    // Choosing an area has no problem of its own to clear.
    expect(problemsAfterChange(problems, before, { ...before, place: { id: 'kasoa', name: 'Kasoa', region: 'Central', district: null } })).toEqual(problems);
  });
});
