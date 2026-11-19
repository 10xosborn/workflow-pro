import { newProjectValues, type PlaceOption, type ProjectFormView } from '@/features/projects/project-form';
import type { CrewRow, ProjectSetup, ProjectSetupView } from '@/features/projects/project-setup';
import type { ProjectsView } from '@/features/projects/ProjectsScreen';

// Demo data for P2's project screens on the dev-only state pages: the form, the project while it's
// set up, and the Projects tab. The people and places follow PLAN.md's examples; the pay is
// invented demo data.

const kasoa: PlaceOption = { id: 'kasoa', name: 'Kasoa', region: 'Central' };
const kasoaPlaces: PlaceOption[] = [kasoa, { id: 'kasoa-new', name: 'Kasoa New Town', region: 'Central' }, { id: 'nyanyano', name: 'Nyanyano Kasoa', region: 'Central' }];

const form = (patch: Partial<ProjectFormView> = {}): ProjectFormView => ({
  mode: 'create',
  values: newProjectValues,
  askName: false,
  placeQuery: '',
  placeResults: { status: 'idle' },
  problems: {},
  saving: false,
  ...patch,
});

const filled = { ...newProjectValues, name: 'House at Kasoa', place: kasoa, ghanaPost: 'CG-0397-5028', address: 'Behind the Methodist school' };

const crew: CrewRow[] = [
  { id: 'kofi', name: 'Kofi Mensah', trade: 'mason', pay: { basis: 'weekly', pesewas: 60000 }, status: 'joined' },
  { id: 'kwame', name: 'Kwame Asante', trade: 'foreman', pay: { basis: 'weekly', pesewas: 70000 }, status: 'invited' },
  { id: 'yaw', name: 'Yaw Boateng', trade: 'labourer', pay: { basis: 'daily', pesewas: 6000 }, status: 'something_wrong' },
  { id: 'akua', name: 'Akua Owusu', trade: 'labourer', pay: { basis: 'daily', pesewas: 6000 }, status: 'invited' },
];

const house = (patch: Partial<ProjectSetup> = {}): ProjectSetupView => ({
  status: 'ready',
  project: {
    id: 'house',
    name: 'House at Kasoa',
    area: { place: 'Kasoa', region: 'Central' },
    ghanaPost: 'CG-0397-5028',
    address: 'Behind the Methodist school',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    start: '07:00',
    end: '16:00',
    pilot: true,
    crew,
    ...patch,
  },
});

export type ProjectState =
  | { screen: 'form'; view: ProjectFormView; offline?: boolean }
  | { screen: 'setup'; view: ProjectSetupView; offline?: boolean }
  | { screen: 'list'; view: ProjectsView; offline?: boolean };

export const projectStates = {
  'form-new': { screen: 'form', view: form() },
  'form-new-ask-name': { screen: 'form', view: form({ askName: true }) },
  'form-area-searching': { screen: 'form', view: form({ placeQuery: 'Kaso', placeResults: { status: 'searching' } }) },
  'form-area-results': { screen: 'form', view: form({ placeQuery: 'Kasoa', placeResults: { status: 'ready', places: kasoaPlaces } }) },
  'form-area-none': { screen: 'form', view: form({ placeQuery: 'Kasoaa', placeResults: { status: 'ready', places: [] } }) },
  'form-area-failed': { screen: 'form', view: form({ placeQuery: 'Kasoa', placeResults: { status: 'failed' } }) },
  'form-filled': { screen: 'form', view: form({ values: filled }) },
  'form-problems': {
    screen: 'form',
    view: form({
      askName: true,
      values: { ...newProjectValues, ghanaPost: 'Kasoa', days: [], start: '16:00', end: '07:00' },
      problems: { name: 'empty', ghanaPost: 'invalid', days: 'none_chosen', hours: 'end_before_start', yourName: 'empty' },
    }),
  },
  'form-saving': { screen: 'form', view: form({ values: filled, saving: true }) },
  'form-refused': { screen: 'form', view: form({ values: filled, error: "That area isn't on our list. Search again and choose one." }) },
  'form-offline': { screen: 'form', view: form({ values: filled }), offline: true },
  'form-edit': { screen: 'form', view: form({ mode: 'edit', values: { ...filled, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] } }) },
  'setup-loading': { screen: 'setup', view: { status: 'loading', name: 'House at Kasoa' } },
  'setup-error': { screen: 'setup', view: { status: 'error', name: 'House at Kasoa' } },
  'setup-setting-up': { screen: 'setup', view: house({ pilot: false, crew: [] }) },
  'setup-waiting-for-crew': { screen: 'setup', view: house({ crew: [] }) },
  'setup-invited': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'invited' as const })) }) },
  'setup-mixed': { screen: 'setup', view: house() },
  'setup-all-joined': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }) },
  'setup-ended-invites': {
    screen: 'setup',
    view: house({
      crew: [crew[0], { ...crew[2], status: 'withdrawn' }, { ...crew[3], status: 'ran_out' }],
    }),
  },
  'setup-offline': { screen: 'setup', view: house(), offline: true },
  'list-loading': { screen: 'list', view: { status: 'loading' } },
  'list-error': { screen: 'list', view: { status: 'error' } },
  'list-empty': { screen: 'list', view: { status: 'ready', projects: [] } },
  'list-several': {
    screen: 'list',
    view: {
      status: 'ready',
      projects: [
        { id: 'house', name: 'House at Kasoa', area: { place: 'Kasoa', region: 'Central' } },
        { id: 'shop', name: 'Shop at Weija', area: { place: 'Weija', region: 'Greater Accra' } },
        { id: 'flat', name: 'Flat for my mother', area: null },
      ],
    },
  },
} satisfies Record<string, ProjectState>;

export type ProjectStateName = keyof typeof projectStates;
