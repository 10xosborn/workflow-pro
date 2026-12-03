// The employer profile form (SUPER_PROMPT 5.3, step 2; combined slice 1): a company's details, or an
// individual's town and note. The checks are the database's (organizations' check constraints and
// update_organization), so a problem shows on its field before anything is sent.
import { hasControl } from '@workflow-pro/shared';

import { checkCompanyName, type OrgPlace, type OrgProjectType, type OrgSize, type OrgType, type Organization } from './employer';
import type { CompanyNameProblem } from './EmployerSetupScreen';

export type OrgProfileValues = {
  name: string;
  industry: string;
  size: OrgSize | null;
  addressText: string;
  place: OrgPlace | null;
  website: string;
  description: string;
  projectTypes: OrgProjectType[];
  registrationNumber: string;
  tin: string;
};

export type OrgProfileProblems = {
  name?: CompanyNameProblem;
  industry?: 'short' | 'long' | 'control';
  addressText?: 'short' | 'long' | 'control';
  website?: 'invalid';
  description?: 'long' | 'control';
  registrationNumber?: 'invalid';
  tin?: 'invalid';
};

/** update_organization's arguments; null clears a field. */
export type OrgProfileArgs = {
  name: string | null;
  industry: string | null;
  size: OrgSize | null;
  addressText: string | null;
  placeId: string | null;
  website: string | null;
  description: string | null;
  projectTypes: OrgProjectType[];
  registrationNumber: string | null;
  tin: string | null;
};

export const industryMax = 60;
export const addressMax = 200;
export const descriptionMax = 500;

export function valuesFrom(org: Organization): OrgProfileValues {
  return {
    name: org.name ?? '',
    industry: org.industry ?? '',
    size: org.size,
    addressText: org.addressText ?? '',
    place: org.place,
    website: org.website ?? '',
    description: org.description ?? '',
    projectTypes: org.projectTypes,
    registrationNumber: org.registrationNumber ?? '',
    tin: org.tin ?? '',
  };
}

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');
const length = (text: string) => Array.from(text).length;
// Postgres's [[:cntrl:]] without the newline, which a description may keep.
const hasControlBesidesNewline = (text: string) => [...text].some((ch) => ch !== '\n' && (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127));
const websiteShape = /^https?:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s\u0000-\u001f\u007f]*)?$/;

/** A website as typed, with https:// added when it has no scheme ("mensah.com"), or null for none. */
export function websiteOf(input: string): string | null {
  const text = input.trim();
  if (text === '') return null;
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
}

/**
 * Checks the form for its type. An individual's profile is only the town and the note; a company's
 * is everything else too. Every problem is reported at once, so the form can mark them all.
 */
export function checkOrgProfile(type: OrgType, values: OrgProfileValues): { ok: true; args: OrgProfileArgs } | { ok: false; problems: OrgProfileProblems } {
  const problems: OrgProfileProblems = {};

  const description = values.description.trim();
  if (hasControlBesidesNewline(description)) problems.description = 'control';
  else if (length(description) > descriptionMax) problems.description = 'long';

  if (type === 'individual') {
    if (Object.keys(problems).length > 0) return { ok: false, problems };
    return {
      ok: true,
      args: { name: null, industry: null, size: null, addressText: null, placeId: values.place?.id ?? null, website: null, description: description || null, projectTypes: [], registrationNumber: null, tin: null },
    };
  }

  const name = checkCompanyName(values.name);
  if (!name.ok) problems.name = name.problem;

  const industry = tidy(values.industry);
  if (industry !== '') {
    if (hasControl(industry)) problems.industry = 'control';
    else if (length(industry) < 2) problems.industry = 'short';
    else if (length(industry) > industryMax) problems.industry = 'long';
  }

  const addressText = tidy(values.addressText);
  if (addressText !== '') {
    if (hasControl(addressText)) problems.addressText = 'control';
    else if (length(addressText) < 3) problems.addressText = 'short';
    else if (length(addressText) > addressMax) problems.addressText = 'long';
  }

  const website = websiteOf(values.website);
  if (website !== null && (website.length > 200 || !websiteShape.test(website))) problems.website = 'invalid';

  const registrationNumber = values.registrationNumber.trim().toUpperCase();
  if (registrationNumber !== '' && !/^[A-Z0-9][A-Z0-9/-]{1,29}$/.test(registrationNumber)) problems.registrationNumber = 'invalid';

  const tin = values.tin.trim().toUpperCase();
  if (tin !== '' && !/^[A-Z][0-9]{10}$/.test(tin)) problems.tin = 'invalid';

  if (Object.keys(problems).length > 0 || !name.ok) return { ok: false, problems };
  return {
    ok: true,
    args: {
      name: name.name,
      industry: industry || null,
      size: values.size,
      addressText: addressText || null,
      placeId: values.place?.id ?? null,
      website,
      description: description || null,
      projectTypes: values.projectTypes,
      registrationNumber: registrationNumber || null,
      tin: tin || null,
    },
  };
}

/** The changed field's problem clears; the rest wait for the next save. */
export function problemsAfterChange(problems: OrgProfileProblems, before: OrgProfileValues, after: OrgProfileValues): OrgProfileProblems {
  const left: OrgProfileProblems = { ...problems };
  for (const key of Object.keys(left) as (keyof OrgProfileProblems)[]) {
    if (before[key] !== after[key]) delete left[key];
  }
  return left;
}
