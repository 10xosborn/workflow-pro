import { describe, expect, it } from '@jest/globals';

import { observeConfig } from '../observe';

// The app's TypeScript has no Node types, so the test types the little of Node it uses, as
// app.config.ts does.
declare const __dirname: string;
type Entry = { name: string; isDirectory(): boolean };
const { readdirSync, readFileSync } = require('node:fs') as {
  readdirSync(path: string, options: { withFileTypes: true }): Entry[];
  readFileSync(path: string, encoding: 'utf8'): string;
};
const { join, relative, sep } = require('node:path') as { join(...parts: string[]): string; relative(from: string, to: string): string; sep: string };

// Value: protects=every route or query parameter the app takes or passes either stays on the phone
// (Observe's filter) or was reviewed as carrying no personal data and naming no record;
// fails_when=a new [segment], typed search parameter or passed parameter has neither;
// why_new=the filter list was only copied by its own test, so a new route could send ids or
// personal data to Expo unnoticed (the /review of PR #11, 2 Dec 2026); seam=none;
// no_claim=parameters built at run time outside these literal forms (the scan fails on any
// `params` it can't read)

const src = join(__dirname, '..', '..');

/** Parameter names reviewed as carrying no personal data and naming no record, each with why. */
const harmless: Record<string, string> = {
  step: 'which profile step is open: about, trade, verify, availability or review',
  mode: 'whether a profile step is built or edited',
  from: 'which screen opened this one',
  document: 'which legal text is open: terms or privacy',
  day: "the date a spot's photos are shown for",
  kind: 'what the add-document flow adds: an ID, a selfie or a certificate',
  type: "what a company's add-document flow adds: its registration, TIN certificate, a director's ID, insurance or a licence",
  state: "a state page's demo state, in fixtures builds only",
  spot: "a state page's demo spot, in fixtures builds only",
};

const filtered = (() => {
  const router = observeConfig.integrations?.['expo-router'];
  return new Set(typeof router === 'object' ? (router.filteredParams ?? []) : []);
})();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** An object literal's keys, split at its top-level commas: `id, day: shownDay` gives id and day. */
function keysOf(body: string): string[] {
  const entries: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (const char of body) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"' || char === '`') quote = char;
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ',' && depth === 0) {
      entries.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  entries.push(current);
  return entries.map((entry) => entry.split(':')[0].trim().replace(/^['"]|['"]$/g, '')).filter((key) => key !== '');
}

/** Every parameter name the app's routes take or pass, with the files it appears in, and any `params` the scan can't read. */
function scan() {
  const names = new Map<string, Set<string>>();
  const unreadable: string[] = [];
  for (const file of sourceFiles(src)) {
    const where = relative(src, file).split(sep).join('/');
    const add = (name: string) => names.set(name, (names.get(name) ?? new Set<string>()).add(where));
    // A route folder or file named [id] or [...rest].
    if (where.startsWith('app/')) for (const [, name] of where.matchAll(/\[(?:\.\.\.)?(\w+)\]/g)) add(name);
    const text = readFileSync(file, 'utf8');
    // What a screen reads, as useLocalSearchParams<{ id: string; day?: string }> types it.
    for (const [, body] of text.matchAll(/use(?:Local|Global)SearchParams<\{([^}]*)\}>/g)) for (const [, name] of body.matchAll(/(\w+)\??\s*:/g)) add(name);
    // What a navigation passes: router.push({ pathname, params: { id, day } }), a Redirect's href,
    // router.setParams({ state }). Anything else in those places is reported, never skipped.
    const passed = [...text.matchAll(/(?:params:\s*|setParams\(\s*)\{([^{}]*)\}/g)];
    const places = text.match(/params:\s*\S|setParams\(\s*\S/g) ?? [];
    if (places.length !== passed.length) unreadable.push(where);
    for (const [, body] of passed) for (const key of keysOf(body)) add(key);
  }
  return { names, unreadable };
}

describe("Observe's filter for route parameters", () => {
  const { names, unreadable } = scan();

  it('finds the parameters the app is known to use', () => {
    expect([...names.keys()]).toEqual(expect.arrayContaining(['id', 'spotId', 'phone', 'email', 'step', 'document']));
  });

  it('can read every parameter object it finds', () => {
    expect(unreadable).toEqual([]);
  });

  it('keeps every parameter on the phone unless it was reviewed as harmless', () => {
    const unreviewed = [...names]
      .filter(([name]) => !filtered.has(name) && !Object.hasOwn(harmless, name))
      .map(([name, files]) => `${name} (${[...files].join(', ')})`);
    expect(unreviewed).toEqual([]);
  });

  it('never lists a filtered parameter as harmless', () => {
    expect(Object.keys(harmless).filter((name) => filtered.has(name))).toEqual([]);
  });
});
