import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { View } from 'react-native';

import type { TabItem } from '@/components/TabBar';

import { ClientProjectScreen } from '../ClientProjectScreen';
import { projectOverviewSchema, projectScreenOf, type ProjectOverviewData } from '../project-overview';

// The client's project screen on project_overview() (P3 build sheet, step 7; section 14; DS-3,
// DS-8, DS-9, DS-10).

const checkIn = (changes: Record<string, unknown> = {}) => ({
  device_at: '2026-11-23T07:12:00+00:00',
  distance_m: 31.4,
  accuracy_m: 12.2,
  pin_status: 'confirmed',
  pin_method: 'gps',
  pin_moved_on: null,
  ...changes,
});
const photo = (id: string, changes: Record<string, unknown> = {}) => ({
  photo_id: id,
  path: `contract-1/${id}.jpg`,
  device_at: '2026-11-23T07:40:00+00:00',
  received_at: '2026-11-23T07:40:05+00:00',
  caption: null,
  state: 'counts',
  reviewed: false,
  worker_name: 'Kofi',
  check_in: checkIn(),
  ...changes,
});
const crew = (id: string, name: string, changes: Record<string, unknown> = {}) => ({
  contract_id: id,
  name,
  trade_key: 'mason',
  is_site_lead: false,
  scheduled: true,
  state: 'not_in',
  in_since: null,
  out_at: null,
  far_from_site: false,
  outside_working_hours: false,
  ...changes,
});
const week = (day: string, changes: Record<string, unknown> = {}) => ({
  day,
  future: false,
  scheduled: true,
  crew_scheduled: 3,
  crew_checked_in: 2,
  crew_held: 0,
  photographed_spot_ids: [],
  spots_photographed: 2,
  spots_total: 4,
  gap: null,
  ...changes,
});
// Monday 23 November on site at Kasoa, seen by a client in Michigan.
const base = {
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'confirmed', pin_version: 2, site_lead_contract_id: 'c-kofi' },
  today: '2026-11-23',
  day: '2026-11-23',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: true, live_spots: 4, any_check_in: true },
  waiting: { pin_proposed: false, spots: [] },
  crew: [
    crew('c-kofi', 'Kofi Mensah', { is_site_lead: true, state: 'in', in_since: '2026-11-23T07:12:00+00:00' }),
    crew('c-yaw', 'Yaw Boateng', { state: 'out', out_at: '2026-11-23T11:30:00+00:00', far_from_site: true }),
    crew('c-akua', 'Akua Owusu', { state: 'held' }),
    crew('c-kwame', 'Kwame Asante', { state: 'not_scheduled', scheduled: false }),
    crew('c-ama', 'Ama Serwaa', { outside_working_hours: true, state: 'in', in_since: '2026-11-23T06:20:00+00:00' }),
  ],
  spots: [
    { spot_id: 'front', name: 'Front wall', reference: null, photo: photo('p-front') },
    { spot_id: 'back', name: 'Back wall', reference: null, photo: photo('p-back', { state: 'held', check_in: checkIn({ pin_status: 'proposed' }) }) },
    { spot_id: 'side', name: 'Side wall', reference: null, photo: photo('p-side', { state: 'doesnt_count', check_in: checkIn({ pin_status: null, distance_m: null }) }) },
    { spot_id: 'gate', name: 'Gate', reference: null, photo: null },
  ],
  week: [
    week('2026-11-23'),
    week('2026-11-24', { future: true }),
    week('2026-11-22', { scheduled: false, crew_checked_in: 0, crew_scheduled: 0 }),
    week('2026-11-20', { gap: 'no_check_in', crew_checked_in: 0 }),
    week('2026-11-19', { gap: 'under_review', crew_checked_in: 0, crew_held: 1 }),
  ].sort((a, b) => a.day.localeCompare(b.day)),
};
const data = (changes: Record<string, unknown> = {}): ProjectOverviewData => projectOverviewSchema.parse({ ...base, ...changes });
const monday = new Date('2026-11-23T12:00:00Z');

describe('the project screen from project_overview()', () => {
  it("says who's on site in section 14's words, with the marks and the site lead", () => {
    const { onSite } = projectScreenOf(data(), 'America/Detroit', monday);
    expect(onSite.map((person) => [person.name, person.status.kind, person.marks ?? [], person.siteLead])).toEqual([
      ['Kofi Mensah', 'in', [], true],
      ['Yaw Boateng', 'checked-out', ['far-from-site'], false],
      ['Akua Owusu', 'being-checked', [], false],
      ['Kwame Asante', 'not-scheduled', [], false],
      ['Ama Serwaa', 'in', ['outside-hours'], false],
    ]);
  });

  it('gives each spot its photo with the pin it was measured from, and the spots with none', () => {
    const screen = projectScreenOf(data(), 'America/Detroit', monday);
    expect(screen.photos.map((p) => [p.spotName, p.pin, p.status, p.metres, p.accuracy])).toEqual([
      ['Front wall', 'confirmed', undefined, 31, 12],
      ['Back wall', 'proposed', 'being-checked', 31, 12],
      ['Side wall', 'none', 'doesnt-count', undefined, 12],
    ]);
    expect(screen.missing).toEqual([{ spotId: 'gate', spotName: 'Gate' }]);
  });

  it("lists this week's days up to today, latest first, leaving out a day nobody works", () => {
    expect(projectScreenOf(data(), 'America/Detroit', monday).days).toEqual([
      { date: '2026-11-23', kind: 'photographed', photographed: 2, total: 4 },
      { date: '2026-11-20', kind: 'no-check-in' },
      { date: '2026-11-19', kind: 'held' },
    ]);
  });

  it('puts what the site lead proposed on the slab before "All up to date"', () => {
    expect(projectScreenOf(data(), 'America/Detroit', monday).slab).toEqual({ kind: 'up-to-date', onSite: 2 });
    expect(projectScreenOf(data({ waiting: { pin_proposed: true, spots: [] } }), 'America/Detroit', monday).slab).toEqual({ kind: 'pin-proposed', name: 'Kofi Mensah' });
    expect(
      projectScreenOf(data({ waiting: { pin_proposed: false, spots: [{ spot_id: 'gate', name: 'Gate', reference_id: 'r', rebase: true }] } }), 'America/Detroit', monday).slab,
    ).toEqual({ kind: 'spot-proposed', spotId: 'gate', spot: 'Gate', name: 'Kofi Mensah' });
    expect(projectScreenOf(data({ crew: [] }), 'America/Detroit', monday).slab).toEqual({ kind: 'waiting-for-crew' });
  });

  it('a client in Toronto at 19:30 sees the last working day, since Ghana is past midnight and work has not started (DS-8)', () => {
    const lastDay = data({ today: '2026-11-24', day: '2026-11-23', day_kind: 'last_working_day' });
    expect(projectScreenOf(lastDay, 'America/Toronto', new Date('2026-11-24T00:30:00Z')).day).toEqual({ kind: 'last-working-day', date: '2026-11-23' });
    const notYet = data({ crew: [crew('c-kofi', 'Kofi Mensah', { is_site_lead: true })] });
    expect(projectScreenOf(notYet, 'America/Toronto', new Date('2026-11-23T06:40:00Z')).day).toEqual({ kind: 'today', startsAt: '07:00' });
  });
});

const tabs: TabItem[] = [
  { key: 'projects', label: 'Projects', icon: 'house', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];
const photoBox = (spotId: string) => <View testID={`photo ${spotId}`} />;

describe('ClientProjectScreen on real data', () => {
  it('words each proof strip by its pin, and each photo and person state (DS-9, DS-10)', async () => {
    await render(<ClientProjectScreen view={{ status: 'ready', project: projectScreenOf(data(), 'America/Detroit', monday) }} tabs={tabs} renderPhoto={photoBox} />);
    expect(screen.getByText('Mon 23 Nov · 07:40 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
    expect(screen.getByText('Mon 23 Nov · 07:40 Ghana time · Kofi · during the 07:12 check-in · 31 m from the proposed site pin · ±12 m')).toBeOnTheScreen();
    expect(screen.getByText('Mon 23 Nov · 07:40 Ghana time · Kofi · during the 07:12 check-in · no site pin yet')).toBeOnTheScreen();
    expect(screen.getByText("Doesn't count")).toBeOnTheScreen();
    expect(screen.getByText('No photo of this spot')).toBeOnTheScreen();
    expect(screen.getByText('Far from the site')).toBeOnTheScreen();
    expect(screen.getByText('Outside working hours')).toBeOnTheScreen();
    expect(screen.getByText('Not scheduled today')).toBeOnTheScreen();
    expect(screen.getByText('Mason · site lead')).toBeOnTheScreen();
    expect(screen.getByText('All up to date · 2 on site today')).toBeOnTheScreen();
  });

  it('the last working day says so in the title, and a proposed pin gets its check from the slab', async () => {
    const onSlabAction = jest.fn();
    const project = projectScreenOf(data({ today: '2026-11-24', day: '2026-11-23', day_kind: 'last_working_day', waiting: { pin_proposed: true, spots: [] } }), 'America/Toronto', new Date('2026-11-24T00:30:00Z'));
    await render(<ClientProjectScreen view={{ status: 'ready', project }} tabs={tabs} renderPhoto={photoBox} onSlabAction={onSlabAction} />);
    expect(screen.getByText('Last working day · Mon 23 Nov')).toBeOnTheScreen();
    expect(screen.getByText('Who was on site')).toBeOnTheScreen();
    expect(screen.getByText('Kofi Mensah proposed the site pin')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check the site pin' }));
    expect(onSlabAction).toHaveBeenCalledTimes(1);
  });
});
