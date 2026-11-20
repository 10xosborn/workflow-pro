// Regression: FINDING-001 — a district named like its town repeated the name ("Wa, Wa, Upper West")
// Found by /design-review on 2026-11-20
// Report: ~/.gstack/projects/10xosborn-workflow-pro/designs/design-audit-20261120/design-audit-127.0.0.1.md
import { describe, expect, it } from '@jest/globals';

import i18n from '@/i18n';

import { areaLine, areaOf, placeContext } from '../area';

const t = i18n.t.bind(i18n);

describe('a place whose district shares its name', () => {
  it('says the town once on the project screens', () => {
    expect(areaLine(t, areaOf({ name: 'Wa', district: 'Wa', region: 'Upper West' }))).toBe('Wa, Upper West');
    expect(areaLine(t, areaOf({ name: 'Ho', district: 'ho', region: 'Volta' }))).toBe('Ho, Volta');
  });

  it('keeps a district that tells same-named towns apart', () => {
    expect(areaLine(t, areaOf({ name: 'Kasoa', district: 'Awutu Senya East Municipal', region: 'Central' }))).toBe(
      'Kasoa, Awutu Senya East Municipal, Central',
    );
  });

  it('gives a search result only its region under the name', () => {
    expect(placeContext(t, { name: 'Wa', district: 'Wa', region: 'Upper West' })).toBe('Upper West');
    expect(placeContext(t, { name: 'Wa', district: 'North Dayi', region: 'Volta' })).toBe('North Dayi, Volta');
  });
});
