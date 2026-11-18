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

// The functions on the base branch whose signature the head changed, or that the head removed.
export function signatureChanges(baseText, headText) {
  const base = functionSignatures(baseText);
  const head = functionSignatures(headText);
  const changes = [];
  for (const [name, signature] of base) {
    if (!head.has(name)) changes.push({ name, kind: 'removed' });
    else if (head.get(name) !== signature) changes.push({ name, kind: 'changed' });
  }
  return changes;
}
