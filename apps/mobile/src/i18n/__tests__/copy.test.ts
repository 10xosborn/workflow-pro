import { describe, expect, it } from '@jest/globals';

import enGB from '../en-GB.json';
import i18n from '../index';

const strings = Object.entries(enGB as Record<string, string>);

describe('the app\'s strings', () => {
  it('are found by their whole key, dots and all', () => {
    expect(i18n.t('app.name')).toBe('WorkFlow Pro');
  });

  // CLAUDE.md and DESIGN.md: no emoji anywhere in the product.
  it('have no emoji', () => {
    const emoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
    expect(strings.filter(([, text]) => emoji.test(text)).map(([key]) => key)).toEqual([]);
  });

  // CLAUDE.md and DESIGN.md: no "AI" wording and no hype words.
  it('have no "AI", "smart", "magic" or "perfect match"', () => {
    const hype = /\bAI\b|\bsmart\b|\bmagic\b|perfect match/i;
    expect(strings.filter(([, text]) => hype.test(text)).map(([key]) => key)).toEqual([]);
  });
});
