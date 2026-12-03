import type { DocumentKind } from './account';

// The terms of use and the privacy notice, version 1, as the keys of their strings, so each can
// be translated with the rest of the app. Both are drafts for the owner's review (PLAN.md, Phase 0
// step 11 and P5): they say only what the plan has decided, and the app marks them as drafts until
// the owner approves the text.
export const documents = {
  terms: {
    title: 'legal.terms.title',
    sections: [
      ['legal.terms.about.heading', 'legal.terms.about.body'],
      ['legal.terms.account.heading', 'legal.terms.account.body'],
      ['legal.terms.record.heading', 'legal.terms.record.body'],
      ['legal.terms.payments.heading', 'legal.terms.payments.body'],
      ['legal.terms.fair.heading', 'legal.terms.fair.body'],
      ['legal.terms.ending.heading', 'legal.terms.ending.body'],
      ['legal.terms.changes.heading', 'legal.terms.changes.body'],
      ['legal.terms.credits.heading', 'legal.terms.credits.body'],
    ],
  },
  privacy: {
    title: 'legal.privacy.title',
    sections: [
      ['legal.privacy.who.heading', 'legal.privacy.who.body'],
      ['legal.privacy.what.heading', 'legal.privacy.what.body'],
      ['legal.privacy.why.heading', 'legal.privacy.why.body'],
      ['legal.privacy.seen.heading', 'legal.privacy.seen.body'],
      ['legal.privacy.services.heading', 'legal.privacy.services.body'],
      ['legal.privacy.location.heading', 'legal.privacy.location.body'],
      ['legal.privacy.keeping.heading', 'legal.privacy.keeping.body'],
      ['legal.privacy.rights.heading', 'legal.privacy.rights.body'],
      ['legal.privacy.changes.heading', 'legal.privacy.changes.body'],
    ],
  },
} as const satisfies Record<DocumentKind, { title: string; sections: readonly (readonly [string, string])[] }>;

/**
 * Whether the document text is still the draft that awaits the owner's yes: no since 3 Dec 2026,
 * when the owner approved the privacy notice, the terms of use and the consent wording.
 */
export const documentsAreDrafts = false;

export function isDocumentKind(value: unknown): value is DocumentKind {
  return value === 'terms' || value === 'privacy';
}
