// Old app versions keep working (PLAN.md section 15, rule 7): an RPC's signature never changes in
// place. These read each public function's entry, its arguments and its return, from the generated
// database types, so CI can compare a pull request's types with its base branch's.

// Each function in the public schema's `Functions` block, by name, as whitespace-free text.
export function functionSignatures(typesText) {
  const signatures = new Map();
  const schema = typesText.indexOf('"public": {');
  if (schema === -1) return signatures;
  const start = typesText.indexOf('Functions: {', schema);
  const end = typesText.indexOf('Enums: {', start);
  if (start === -1 || end === -1) return signatures;
  const block = typesText.slice(start + 'Functions: {'.length, end);
  const names = [...block.matchAll(/^\s*"([A-Za-z0-9_]+)":\s*$/gm)];
  names.forEach((match, index) => {
    const from = match.index + match[0].length;
    const to = index + 1 < names.length ? names[index + 1].index : block.lastIndexOf('}');
    signatures.set(match[1], block.slice(from, to).replace(/\s+/g, '').replace(/,$/, ''));
  });
  return signatures;
}

// The parts of `text` between the commas outside any brackets or quotes.
function topLevelParts(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if ('{[(<'.includes(c)) depth += 1;
    else if ('}])>'.includes(c)) depth -= 1;
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

// Where the bracket opening at `from` closes, skipping quoted text; -1 when it doesn't.
function closingBracket(text, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if ('{[(<'.includes(c)) depth += 1;
    else if ('}])>'.includes(c)) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// A signature that returns an object (or a list of them): its fields by name, and the text around
// the object. Undefined for any other return.
function returnedObject(signature) {
  const at = signature.indexOf('Returns:{');
  if (at === -1) return undefined;
  const open = at + 'Returns:'.length;
  const close = closingBracket(signature, open);
  if (close === -1) return undefined;
  const fields = new Map();
  for (const part of topLevelParts(signature.slice(open + 1, close))) {
    const field = /^"([A-Za-z0-9_]+)":(.+)$/s.exec(part);
    if (!field) return undefined;
    fields.set(field[1], field[2]);
  }
  return { around: signature.slice(0, open) + signature.slice(close + 1), fields };
}

// True when the head takes the same arguments and returns every field the base did, each unchanged,
// plus new ones: what a column added to the table an RPC returns does. An app in the field reads
// the fields it knows, and rule 7 lets a migration add a column; a field changed or gone, or an
// argument changed, is still a change in place.
function onlyAddsReturnFields(baseSignature, headSignature) {
  const base = returnedObject(baseSignature);
  const head = returnedObject(headSignature);
  if (!base || !head || base.around !== head.around || head.fields.size <= base.fields.size) return false;
  return [...base.fields].every(([name, type]) => head.fields.get(name) === type);
}

// The functions on the base branch whose signature the head changed, or that the head removed.
export function signatureChanges(baseText, headText) {
  const base = functionSignatures(baseText);
  const head = functionSignatures(headText);
  const changes = [];
  for (const [name, signature] of base) {
    if (!head.has(name)) changes.push({ name, kind: 'removed' });
    else if (head.get(name) !== signature && !onlyAddsReturnFields(signature, head.get(name))) changes.push({ name, kind: 'changed' });
  }
  return changes;
}
