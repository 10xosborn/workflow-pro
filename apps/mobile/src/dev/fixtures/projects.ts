import { newProjectValues, type PlaceOption, type ProjectFormView } from '@/features/projects/project-form';
import type { SiteSetupStep } from '@/features/projects/project-overview';
import type { CrewRow, ProjectSetup, ProjectSetupView } from '@/features/projects/project-setup';
import type { ProjectsView } from '@/features/projects/ProjectsScreen';

// Demo data for P2's project screens on the dev-only state pages: the form, the project while it's
// set up, and the Projects tab. The people follow PLAN.md's examples; the places, their districts
// and their order are what search_places gives on the seeded GeoNames places; the pay is invented
// demo data.

const kasoa: PlaceOption = { id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' };
// "Kaso": the two towns called Nkaso in the Western region are told apart by their districts.
const kasoPlaces: PlaceOption[] = [
  { id: 'kaso', name: 'Kaso', region: 'Ashanti', district: 'Obuasi' },
  kasoa,
  { id: 'kasoveko', name: 'Kasoveko', region: 'Volta', district: 'Ketu North District' },
  { id: 'nkaso-prestea', name: 'Nkaso', region: 'Western', district: 'Prestea-Huni Valley' },
  { id: 'nkaso-wassa', name: 'Nkaso', region: 'Western', district: 'Wassa Amenfi East' },
];
// "Ada": GeoNames gives the Ada in Greater Accra no district.
const adaPlaces: PlaceOption[] = [
  { id: 'ada-central', name: 'Ada', region: 'Central', district: 'Gomoa West' },
  { id: 'ada-accra', name: 'Ada', region: 'Greater Accra', district: null },
  { id: 'ada-volta', name: 'Ada', region: 'Volta', district: 'Akatsi District' },
  { id: 'ada-fua', name: 'Ada Fua', region: 'Greater Accra', district: 'Ada East' },
];

// The client follows the work from abroad (PLAN.md's pilot), so the hours show Detroit's clock too.
const form = (patch: Partial<ProjectFormView> = {}): ProjectFormView => ({
  mode: 'create',
  values: newProjectValues,
  askName: false,
  placeQuery: '',
  placeResults: { status: 'idle' },
  problems: {},
  saving: false,
  viewerZone: 'America/Detroit',
  endRange: { first: '2026-11-23', last: '2031-11-23' },
  ...patch,
});

const filled = { ...newProjectValues, name: 'House at Kasoa', place: kasoa, ghanaPost: 'CG-0397-5028', address: 'Behind the Methodist school' };

const crew: CrewRow[] = [
  { id: 'kofi', name: 'Kofi Mensah', trade: 'mason', pay: { basis: 'weekly', pesewas: 60000 }, status: 'joined', superseded: false },
  { id: 'kwame', name: 'Kwame Asante', trade: 'foreman', pay: { basis: 'weekly', pesewas: 70000 }, status: 'invited', superseded: false },
  { id: 'yaw', name: 'Yaw Boateng', trade: 'labourer', pay: { basis: 'daily', pesewas: 6000 }, status: 'something_wrong', superseded: false },
  { id: 'akua', name: 'Akua Owusu', trade: 'labourer', pay: { basis: 'daily', pesewas: 6000 }, status: 'invited', superseded: false },
];

const house = (patch: Partial<ProjectSetup> = {}, offlineSince?: string): ProjectSetupView => ({
  status: 'ready',
  project: {
    id: 'house',
    name: 'House at Kasoa',
    area: { place: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' },
    ghanaPost: 'CG-0397-5028',
    address: 'Behind the Methodist school',
    days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    start: '07:00',
    end: '16:00',
    endDate: null,
    pilot: true,
    crew,
    ...patch,
  },
  offlineSince,
});

const projects: ProjectsView & { status: 'ready' } = {
  status: 'ready',
  projects: [
    { id: 'house', name: 'House at Kasoa', area: { place: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' } },
    { id: 'shop', name: 'Shop at Ada', area: { place: 'Ada', region: 'Greater Accra', district: null } },
    { id: 'flat', name: 'Flat for my mother', area: null },
  ],
};

export type ProjectState =
  | { screen: 'form'; view: ProjectFormView; offline?: boolean }
  | { screen: 'setup'; view: ProjectSetupView; offline?: boolean; site?: { step: SiteSetupStep; lead: string | null } }
  | { screen: 'list'; view: ProjectsView; offline?: boolean; readOnly?: boolean };

export const projectStates = {
  'form-new': { screen: 'form', view: form() },
  'form-new-ask-name': { screen: 'form', view: form({ askName: true }) },
  'form-in-ghana': { screen: 'form', view: form({ viewerZone: 'Africa/Accra' }) },
  'form-area-searching': { screen: 'form', view: form({ placeQuery: 'Kaso', placeResults: { status: 'searching' } }) },
  'form-area-results': { screen: 'form', view: form({ placeQuery: 'Kaso', placeResults: { status: 'ready', places: kasoPlaces } }) },
  'form-area-no-district': { screen: 'form', view: form({ placeQuery: 'Ada', placeResults: { status: 'ready', places: adaPlaces } }) },
  'form-area-none': { screen: 'form', view: form({ placeQuery: 'Kasoaa', placeResults: { status: 'ready', places: [] } }) },
  'form-area-failed': { screen: 'form', view: form({ placeQuery: 'Kasoa', placeResults: { status: 'failed' } }) },
  'form-filled': { screen: 'form', view: form({ values: filled }) },
  // Combined slice 1: the end date, set; the chooser opens from "Change the end date".
  'form-end-date': { screen: 'form', view: form({ mode: 'edit', values: { ...filled, endDate: '2027-03-31' } }) },
  'form-problems': {
    screen: 'form',
    view: form({
      askName: true,
      values: { ...newProjectValues, ghanaPost: 'Kasoa', days: [], start: '16:00', end: '07:00' },
      problems: { name: 'empty', ghanaPost: 'invalid', days: 'none_chosen', hours: 'end_before_start', yourName: 'empty' },
    }),
  },
  'form-problems-long': {
    screen: 'form',
    view: form({
      askName: true,
      values: { ...filled, name: 'House at Kasoa '.repeat(6), address: 'Behind the Methodist school '.repeat(8), yourName: 'Akosua Mensah '.repeat(8) },
      problems: { name: 'long', address: 'long', yourName: 'long' },
    }),
  },
  'form-problems-hidden-character': {
    screen: 'form',
    view: form({
      askName: true,
      values: { ...filled, yourName: 'Akosua Mensah' },
      problems: { name: 'control', address: 'control', yourName: 'control' },
    }),
  },
  'form-saving': { screen: 'form', view: form({ values: filled, saving: true }) },
  'form-refused': { screen: 'form', view: form({ values: filled, error: 'You can make up to 20 projects a day. Try again tomorrow.' }) },
  'form-offline': { screen: 'form', view: form({ values: filled }), offline: true },
  'form-edit': { screen: 'form', view: form({ mode: 'edit', values: { ...filled, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] } }) },
  'setup-loading': { screen: 'setup', view: { status: 'loading', name: 'House at Kasoa' } },
  'setup-error': { screen: 'setup', view: { status: 'error', name: 'House at Kasoa' } },
  'setup-setting-up': { screen: 'setup', view: house({ pilot: false, crew: [] }) },
  'setup-waiting-for-crew': { screen: 'setup', view: house({ crew: [] }) },
  'setup-invited': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'invited' as const })) }) },
  'setup-mixed': { screen: 'setup', view: house() },
  'setup-all-joined': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }) },
  'setup-name-site-lead': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }), site: { step: { kind: 'name-site-lead' }, lead: null } },
  'setup-waiting-for-pin': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }), site: { step: { kind: 'waiting-for-pin', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' } },
  'setup-pin-proposed': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }), site: { step: { kind: 'pin-proposed', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' } },
  'setup-spot-proposed': {
    screen: 'setup',
    view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }),
    site: { step: { kind: 'spot-proposed', spotId: 'front', spot: 'Front wall', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' },
  },
  'setup-waiting-for-check-in': { screen: 'setup', view: house({ crew: crew.map((row) => ({ ...row, status: 'joined' as const })) }), site: { step: { kind: 'waiting-for-check-in' }, lead: 'Kofi Mensah' } },
  // Yaw said something wasn't right, and the admin recorded him again with new terms, which he took.
  'setup-recorded-again': {
    screen: 'setup',
    view: house({
      crew: [
        crew[0],
        { ...crew[2], superseded: true },
        { ...crew[3], status: 'joined' },
        { ...crew[2], id: 'yaw-again', pay: { basis: 'daily', pesewas: 7000 }, status: 'joined' },
      ],
    }),
  },
  'setup-ended-invites': {
    screen: 'setup',
    view: house({
      crew: [crew[0], { ...crew[2], status: 'withdrawn' }, { ...crew[3], status: 'ran_out' }],
    }),
  },
  'setup-work-ended': { screen: 'setup', view: house({ crew: [{ ...crew[0], status: 'ended' }, { ...crew[3], status: 'joined' }] }) },
  'setup-no-district': { screen: 'setup', view: house({ name: 'Shop at Ada', area: { place: 'Ada', region: 'Greater Accra', district: null } }) },
  'setup-offline': { screen: 'setup', view: house({}, '2026-11-20T07:40:00Z'), offline: true },
  'list-loading': { screen: 'list', view: { status: 'loading' } },
  'list-error': { screen: 'list', view: { status: 'error' } },
  'list-empty': { screen: 'list', view: { status: 'ready', projects: [] } },
  // A site supervisor reads the team's projects but makes none (combined slice 1).
  'list-empty-read-only': { screen: 'list', view: { status: 'ready', projects: [] }, readOnly: true },
  'list-one': { screen: 'list', view: { status: 'ready', projects: projects.projects.slice(0, 1) } },
  'list-several': { screen: 'list', view: projects },
  'list-offline': { screen: 'list', view: { ...projects, offlineSince: '2026-11-20T07:40:00Z' }, offline: true },
} satisfies Record<string, ProjectState>;

export type ProjectStateName = keyof typeof projectStates;
