import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildTokens, readFrontMatter, renderTokens, TokenError } from './tokens.mjs';

const designMarkdown = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'DESIGN.md'),
  'utf8',
);

const minimal = {
  colors: { ink: '#111111' },
  typography: {},
  rounded: { chip: '8px' },
  spacing: {},
  components: {},
};

function throwsCode(fn, code) {
  assert.throws(fn, (error) => error instanceof TokenError && error.code === code);
}

describe('buildTokens with DESIGN.md', () => {
  const tokens = buildTokens(readFrontMatter(designMarkdown));

  it('keeps colours as upper-case hex', () => {
    assert.equal(tokens.colors.blue, '#004E89');
    assert.equal(tokens.colors['on-orange'], '#111111');
  });

  it('turns px into numbers and em letter-spacing into points', () => {
    assert.equal(tokens.spacing['2xl'], 32);
    assert.equal(tokens.typography.title.fontSize, 24);
    assert.equal(tokens.typography.title.letterSpacing, -0.24);
  });

  it('maps tnum to tabular figures', () => {
    assert.deepEqual(tokens.typography.figure.fontVariant, ['tabular-nums']);
    assert.equal(tokens.typography.body.fontVariant, undefined);
  });

  it('resolves component references', () => {
    assert.deepEqual(tokens.components.block, {
      backgroundColor: '#FFFFFF',
      baseColor: '#B4C1CC',
      baseHeight: 4,
      rounded: 12,
      padding: 16,
    });
    assert.equal(tokens.components['button-primary'].textColor, '#111111');
  });
});

describe("buildTokens refuses what it can't read", () => {
  it('a reference to a missing token', () => {
    throwsCode(
      () => buildTokens({ ...minimal, components: { x: { backgroundColor: '{colors.nope}' } } }),
      'design_md_reference',
    );
  });

  it('an unknown typography property', () => {
    throwsCode(
      () =>
        buildTokens({
          ...minimal,
          typography: { body: { fontFamily: 'Onest', fontWeight: 500, fontSize: '17px', lineHeight: '24px', fontStyle: 'italic' } },
        }),
      'design_md_value',
    );
  });

  it('a colour that is not #RRGGBB', () => {
    throwsCode(() => buildTokens({ ...minimal, colors: { ink: 'black' } }), 'design_md_value');
  });

  it('a missing section', () => {
    throwsCode(() => buildTokens({ colors: {} }), 'design_md_front_matter');
  });

  it('a file without front matter', () => {
    throwsCode(() => readFrontMatter('# DESIGN.md\n'), 'design_md_front_matter');
  });
});

describe('renderTokens', () => {
  it('writes typed constants, quoting keys that need it', () => {
    const source = renderTokens(buildTokens({ ...minimal, colors: { 'blue-900': '#003760' } }));
    assert.match(source, /^\/\/ Generated from DESIGN\.md/);
    assert.match(source, /export const colors = \{\n {2}'blue-900': '#003760',\n\} as const;\n/);
    assert.match(source, /export const rounded = \{\n {2}chip: 8,\n\} as const;\n/);
    assert.match(source, /export const components = \{\} as const;\n$/);
  });
});
