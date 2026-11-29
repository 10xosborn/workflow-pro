// Turns DESIGN.md's front matter into the source of apps/mobile/src/theme/tokens.ts.
import { parse } from 'yaml';

export class TokenError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function readFrontMatter(markdown) {
  const lines = markdown.split(/\r?\n/);
  if (lines[0] !== '---') {
    throw new TokenError('design_md_front_matter', "DESIGN.md doesn't start with a --- front-matter block");
  }
  const end = lines.indexOf('---', 1);
  if (end === -1) {
    throw new TokenError('design_md_front_matter', "DESIGN.md's front matter has no closing ---");
  }
  return parse(lines.slice(1, end).join('\n'));
}

function px(value, where) {
  if (typeof value === 'number') return value;
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(String(value));
  if (!match) throw new TokenError('design_md_value', `${where}: expected a px value, got ${value}`);
  return Number(match[1]);
}

function round(value) {
  return Math.round(value * 100) / 100;
}

const typographyKeys = new Set(['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing', 'fontFeature']);

function typographyStyle(name, style) {
  for (const key of Object.keys(style)) {
    if (!typographyKeys.has(key)) {
      throw new TokenError('design_md_value', `typography.${name}: unknown property ${key}`);
    }
  }
  const fontSize = px(style.fontSize, `typography.${name}.fontSize`);
  const out = {
    fontFamily: String(style.fontFamily),
    fontWeight: String(style.fontWeight),
    fontSize,
    lineHeight: px(style.lineHeight, `typography.${name}.lineHeight`),
  };
  if (style.letterSpacing !== undefined) {
    const em = /^(-?\d+(?:\.\d+)?)em$/.exec(String(style.letterSpacing));
    out.letterSpacing = em
      ? round(Number(em[1]) * fontSize)
      : px(style.letterSpacing, `typography.${name}.letterSpacing`);
  }
  if (style.fontFeature !== undefined) {
    if (style.fontFeature !== 'tnum') {
      throw new TokenError('design_md_value', `typography.${name}: unknown fontFeature ${style.fontFeature}`);
    }
    out.fontVariant = ['tabular-nums'];
  }
  return out;
}

function mapValues(object, fn) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(key, value)]));
}

export function buildTokens(frontMatter) {
  for (const section of ['colors', 'typography', 'rounded', 'spacing', 'components']) {
    if (!frontMatter?.[section] || typeof frontMatter[section] !== 'object') {
      throw new TokenError('design_md_front_matter', `DESIGN.md's front matter has no ${section} section`);
    }
  }
  const colors = mapValues(frontMatter.colors, (name, value) => {
    if (!/^#[0-9A-F]{6}$/i.test(String(value))) {
      throw new TokenError('design_md_value', `colors.${name}: expected a #RRGGBB colour, got ${value}`);
    }
    return String(value).toUpperCase();
  });
  const typography = mapValues(frontMatter.typography, typographyStyle);
  const rounded = mapValues(frontMatter.rounded, (name, value) => px(value, `rounded.${name}`));
  const spacing = mapValues(frontMatter.spacing, (name, value) => px(value, `spacing.${name}`));
  const resolved = { colors, rounded, spacing };

  const components = mapValues(frontMatter.components, (component, props) =>
    mapValues(props, (prop, value) => {
      const where = `components.${component}.${prop}`;
      const reference = /^\{([a-z]+)\.([\w-]+)\}$/.exec(String(value));
      if (reference) {
        const [, section, name] = reference;
        const target = resolved[section]?.[name];
        if (target === undefined) {
          throw new TokenError('design_md_reference', `${where}: ${value} names no token`);
        }
        return target;
      }
      if (/px$/.test(String(value))) return px(value, where);
      if (/^#[0-9A-F]{6}$/i.test(String(value))) return String(value).toUpperCase();
      throw new TokenError('design_md_value', `${where}: can't read ${value}`);
    }),
  );

  return { colors, typography, rounded, spacing, components };
}

function toSource(value, depth = 0) {
  if (Array.isArray(value)) return `[${value.map((item) => toSource(item, depth)).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    if (Object.keys(value).length === 0) return '{}';
    const pad = '  '.repeat(depth + 1);
    const lines = Object.entries(value).map(([key, item]) => {
      const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`;
      return `${pad}${name}: ${toSource(item, depth + 1)},`;
    });
    return `{\n${lines.join('\n')}\n${'  '.repeat(depth)}}`;
  }
  if (typeof value === 'string') return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  return String(value);
}

export function renderTokens(tokens) {
  const sections = Object.entries(tokens).map(
    ([name, value]) => `export const ${name} = ${toSource(value)} as const;\n`,
  );
  return [
    "// Generated from DESIGN.md's front matter by `npm run tokens`. Don't edit by hand.\n",
    ...sections,
  ].join('\n');
}

export function tokensSource(designMarkdown) {
  return renderTokens(buildTokens(readFrontMatter(designMarkdown)));
}
