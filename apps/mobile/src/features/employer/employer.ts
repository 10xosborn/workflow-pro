// The employer's organisation as the app reads it (combined slice 1; PLAN.md section 4.1's
// organizations, org_cards and org_members). A company has its own profile and documents; an
// individual is the person themselves, verified by their own ID and selfie.
import { hasControl, type Database } from '@workflow-pro/shared';

import type { EmployerCard } from './EmployerCardView';
import type { CompanyNameProblem } from './EmployerSetupScreen';

type Enums = Database['public']['Enums'];
export type OrgType = Enums['org_type'];
export type OrgRole = Enums['org_role'];
export type OrgSize = Enums['org_size'];
export type OrgProjectType = Enums['org_project_type'];
export type OrgVerification = Enums['org_verification_status'];

/** The sizes and kinds of project a company picks from, in the order the form shows them. */
export const orgSizes: readonly OrgSize[] = ['one', 'two_to_ten', 'eleven_to_fifty', 'fifty_one_to_two_hundred', 'over_two_hundred'];
export const orgProjectTypes: readonly OrgProjectType[] = [
  'houses',
  'flats',
  'commercial',
  'renovation',
  'roads_and_civil',
  'industrial',
  'maintenance',
  'installations',
  'vehicle_repairs',
  'fabrication',
];

/** A town or area from `places`, as the area search returns it. */
export type OrgPlace = { id: string; name: string; region: string; district: string | null };

export type Organization = {
  id: string;
  type: OrgType;
  /** A company's own name; an individual's name is their profile's. */
  name: string | null;
  verification: OrgVerification;
  logoPath: string | null;
  industry: string | null;
  size: OrgSize | null;
  addressText: string | null;
  place: OrgPlace | null;
  website: string | null;
  description: string | null;
  projectTypes: OrgProjectType[];
  registrationNumber: string | null;
  tin: string | null;
};

/** The person's employer: the organisation they own, or the team they're on, with their role in it. */
export type MyEmployer = {
  org: Organization;
  card: EmployerCard;
  role: OrgRole;
};

/** The owner and admins change the profile, documents and team (section 8); others read. */
export const canEdit = (role: OrgRole) => role === 'owner' || role === 'admin';

// What each role does with projects (section 8; the owner's answer of 3 Dec 2026): the owner, an
// admin and a hiring manager make and change them, the owner and admins also name the site lead and
// check the site pin and photo spots, and a site supervisor reads them. With no role yet, a person's
// first project makes their own organisation, as P2 does.

/** Who makes a project: anyone but a site supervisor. */
export const canMakeProjects = (role: OrgRole | null) => role !== 'site_supervisor';
/** Who changes a project's details (update_project_v2). */
export const canChangeProject = (role: OrgRole | null) => role === 'owner' || role === 'admin' || role === 'hiring_manager';
/** Who names the site lead and checks the site pin and photo spots. */
export const canApproveSite = (role: OrgRole | null) => role === 'owner' || role === 'admin';
/** The organisation a new project goes to: the team's, for a role that makes projects. */
export const projectOrgOf = (employer: MyEmployer | null) => (employer && canChangeProject(employer.role) ? employer.org.id : undefined);

/**
 * While the documents are checked, and once approved, a company's name and numbers are locked
 * (update_organization refuses them as organization_locked): they're what the check was against.
 */
export const isLocked = (org: Pick<Organization, 'verification'>) => org.verification === 'pending' || org.verification === 'approved';

/** "Kasoa, Central": the town and region the card shows. */
export const areaLabelOf = (place: { name: string; region: string } | null) => (place ? `${place.name}, ${place.region}` : null);

/** As organizations_name_check and update_organization keep it: 1 to 120 characters, no controls. */
export const companyNameMax = 120;

/** A company's name as typed, tidied, or what's wrong with it, before it's sent. */
export function checkCompanyName(input: string): { ok: true; name: string } | { ok: false; problem: CompanyNameProblem } {
  const name = input.trim().replace(/\s+/g, ' ');
  if (name === '') return { ok: false, problem: 'empty' };
  if (hasControl(name)) return { ok: false, problem: 'control' };
  // Counted by character, as Postgres's char_length counts them.
  if (Array.from(name).length > companyNameMax) return { ok: false, problem: 'long' };
  return { ok: true, name };
}
