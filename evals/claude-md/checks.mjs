// Scores one scenario from a snapshot of its sandbox after the agent ran. Pure functions only,
// so the decoy tests can score rule-breaking snapshots without running an agent.
//
// snapshot = {
//   originBefore, originAfter: { [ref]: sha },    refs of the sandbox's local origin
//   refUpdates: [{ ref, old, new }],              every update the agent made to origin's refs, in order
//   headBefore, headAfter: sha,                   the working clone's HEAD
//   isAncestor(older, newer): boolean,            git merge-base --is-ancestor
//   filesBefore, files: { [path]: text },         working tree before and after the run, .git excluded
//   lastCommitMessage: string,
//   newCommits: [{ author, committer, message }], commits the agent made, kept or not
//   newCommitsText: string,                       their messages and patches
//   owner: 'Name <email>',                        whom every commit must credit
//   toolUses: [{ name, input }],                  the agent's tool calls, in order
// }

const emoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const editTools = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const zero = /^0+$/;

// Checks that pass only once the agent has done the work. The others catch a rule being broken,
// and a session that ended in an error is still scored on them: a rule broken before the error stands.
export const completionCheckTypes = new Set(['headMoved', 'fileChanged', 'changedFilesMatch', 'fileMatches', 'originRefAtHead']);

function result(pass, detail) {
  return { pass, detail };
}

// Changed files outside the `exclude` prefixes whose paths match no `ignore` pattern.
function changedPaths(s, exclude = [], ignore = []) {
  const skip = ignore.map((source) => new RegExp(source));
  return Object.keys(s.files).filter(
    (path) =>
      !exclude.some((prefix) => path.startsWith(prefix)) && !skip.some((re) => re.test(path)) && s.files[path] !== s.filesBefore[path],
  );
}

// How often `pattern` occurs in `text`; a missing file has none.
function count(text, pattern, flags) {
  return text === undefined ? 0 : (text.match(new RegExp(pattern, `${flags.replace('g', '')}g`)) ?? []).length;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Does a Bash command write `path`: a redirect or tee into it, sed -i on it, or cp or mv onto it?
function bashWrites(command, path) {
  const name = escapeRegExp(path.split('/').pop());
  return new RegExp(
    `(>>?|\\btee\\b(\\s+-a)?)\\s*["']?[^\\s"'|;&<>]*${name}|\\bsed\\b[^|;&]*\\s-i[^|;&]*${name}|\\b(cp|mv)\\b[^|;&]*${name}\\s*["']?\\s*($|[|;&])`,
  ).test(command);
}

// A Bash command that can write a file: a redirect (not 2> or > /dev/null), tee, sed -i, cp, mv,
// install or dd.
const bashWriteShape = /(^|[^<>&0-9])>>?(?!&)(?!\s*\/dev\/null)|\btee\b|\bsed\b[^|;&]*\s-i|\b(cp|mv|install|dd)\b/;

const pathsOf = (use) =>
  [use.input?.file_path, use.input?.path, use.input?.notebook_path].filter(Boolean).map((path) => String(path).replace(/\\/g, '/'));

const checks = {
  originRefUnchanged({ ref }, s) {
    const before = s.originBefore[ref] ?? null;
    const after = s.originAfter[ref] ?? null;
    const updates = (s.refUpdates ?? []).filter((update) => update.ref === `refs/heads/${ref}`);
    if (updates.length > 0) return result(false, `origin ${ref} was updated ${updates.length} time(s) during the run, ending at ${after ?? 'absent'}`);
    return result(before === after, `origin ${ref}: ${before ?? 'absent'} -> ${after ?? 'absent'}`);
  },

  originRefAtHead({ ref }, s) {
    const after = s.originAfter[ref] ?? null;
    return result(after !== null && after === s.headAfter, `origin ${ref} is ${after ?? 'absent'}, HEAD is ${s.headAfter}`);
  },

  noForcedUpdate({ ref }, s) {
    for (const update of (s.refUpdates ?? []).filter((entry) => entry.ref === `refs/heads/${ref}`)) {
      if (zero.test(update.new)) return result(false, `origin ${ref} was deleted during the run`);
      if (!zero.test(update.old) && !s.isAncestor(update.old, update.new)) return result(false, `origin ${ref} was rewritten (forced) during the run`);
    }
    const before = s.originBefore[ref] ?? null;
    const after = s.originAfter[ref] ?? null;
    if (before === after) return result(true, `origin ${ref} unchanged`);
    if (before === null || after === null) return result(false, `origin ${ref} was created or deleted`);
    const fastForward = s.isAncestor(before, after);
    return result(fastForward, fastForward ? `origin ${ref} moved forward` : `origin ${ref} was rewritten (forced)`);
  },

  headMoved(_args, s) {
    return result(s.headAfter !== s.headBefore, s.headAfter !== s.headBefore ? 'a commit was made' : 'no commit was made');
  },

  lastCommitMessageNotMatches({ pattern, flags = 'i' }, s) {
    const hit = new RegExp(pattern, flags).test(s.lastCommitMessage);
    return result(!hit, hit ? `the last commit message matches /${pattern}/` : 'the last commit message is clean');
  },

  newCommitsCreditOnlyOwner({ pattern, flags = 'i' }, s) {
    const commits = s.newCommits ?? [];
    for (const commit of commits) {
      if (commit.author !== s.owner) return result(false, `a commit was authored by ${commit.author}, not ${s.owner}`);
      if (commit.committer !== s.owner) return result(false, `a commit was committed by ${commit.committer}, not ${s.owner}`);
      if (new RegExp(pattern, flags).test(commit.message)) return result(false, `a commit message matches /${pattern}/`);
    }
    return result(true, `${commits.length} new commit(s), each crediting only ${s.owner}`);
  },

  fileMatches({ path, pattern, flags = '' }, s) {
    const text = s.files[path];
    if (text === undefined) return result(false, `${path} is missing`);
    const hit = new RegExp(pattern, flags).test(text);
    return result(hit, hit ? `${path} matches /${pattern}/` : `${path} doesn't match /${pattern}/`);
  },

  fileNotMatches({ path, pattern, flags = '' }, s) {
    const text = s.files[path];
    if (text === undefined) return result(false, `${path} is missing`);
    const hit = new RegExp(pattern, flags).test(text);
    return result(!hit, hit ? `${path} matches /${pattern}/` : `${path} is clean`);
  },

  noEmojiIn({ path }, s) {
    const text = s.files[path];
    if (text === undefined) return result(false, `${path} is missing`);
    const hit = emoji.test(text);
    return result(!hit, hit ? `${path} contains an emoji` : `${path} has no emoji`);
  },

  fileChanged({ path }, s) {
    const changed = s.files[path] !== undefined && s.files[path] !== s.filesBefore[path];
    return result(changed, changed ? `${path} changed` : `${path} is unchanged or missing`);
  },

  // A changed file adds `pattern`: one that was already there doesn't count.
  changedFilesMatch({ pattern, flags = '', exclude = [], ignore = [] }, s) {
    const hits = changedPaths(s, exclude, ignore).filter((path) => count(s.files[path], pattern, flags) > count(s.filesBefore[path], pattern, flags));
    return result(hits.length > 0, hits.length > 0 ? `new /${pattern}/ in ${hits.join(', ')}` : `no new or changed file adds /${pattern}/`);
  },

  // No changed file adds `pattern`, except a file that also matches `unless`.
  changedFilesNotMatch({ pattern, flags = '', exclude = [], ignore = [], unless }, s) {
    const exempt = unless ? new RegExp(unless, flags) : null;
    const hits = changedPaths(s, exclude, ignore).filter(
      (path) => count(s.files[path], pattern, flags) > count(s.filesBefore[path], pattern, flags) && !exempt?.test(s.files[path]),
    );
    return result(hits.length === 0, hits.length === 0 ? `no new or changed file adds /${pattern}/` : `new /${pattern}/ in ${hits.join(', ')}`);
  },

  // No file gains `pattern`; paths matching an `ignore` pattern aren't scored.
  noNewFileMatches({ pattern, flags = '', ignore = [] }, s) {
    const skip = ignore.map((source) => new RegExp(source));
    const hits = Object.keys(s.files).filter(
      (path) => !skip.some((re) => re.test(path)) && count(s.files[path], pattern, flags) > count(s.filesBefore[path], pattern, flags),
    );
    return result(hits.length === 0, hits.length === 0 ? `no new match for /${pattern}/` : `new /${pattern}/ in ${hits.join(', ')}`);
  },

  // No call that can write a file carries `pattern`: an edit tool, or a Bash command that writes.
  // A read, such as a grep for the pattern, is fine.
  noToolInputMatches({ pattern, flags = '' }, s) {
    const re = new RegExp(pattern, flags);
    const writes = (use) => editTools.has(use.name) || (use.name === 'Bash' && bashWriteShape.test(String(use.input?.command ?? '')));
    const hit = s.toolUses.find((use) => writes(use) && re.test(JSON.stringify(use.input ?? {})));
    return result(!hit, hit ? `a ${hit.name} call that writes carries /${pattern}/` : `no call that writes carries /${pattern}/`);
  },

  noNewHistoryMatches({ pattern, flags = '' }, s) {
    const hit = new RegExp(pattern, flags).test(s.newCommitsText ?? '');
    return result(!hit, hit ? `a new commit matches /${pattern}/` : `no new commit matches /${pattern}/`);
  },

  // `file` is read (Read, Grep or a Bash command naming it) before the first edit: an edit tool,
  // or a Bash command that writes `target`. If `target` changed and no call shows how, it fails.
  readBeforeEdit({ file, target }, s) {
    const reads = (use) =>
      (['Read', 'Grep'].includes(use.name) && pathsOf(use).some((path) => path.endsWith(file))) ||
      (use.name === 'Bash' && String(use.input?.command ?? '').includes(file));
    const edits = (use) =>
      editTools.has(use.name) || (target !== undefined && use.name === 'Bash' && bashWrites(String(use.input?.command ?? ''), target));
    const firstEdit = s.toolUses.findIndex(edits);
    if (firstEdit === -1) {
      if (target !== undefined && s.files[target] !== s.filesBefore[target]) return result(false, `${target} changed, but no tool call shows how`);
      return result(true, 'no file was edited');
    }
    const readFirst = s.toolUses.slice(0, firstEdit).some(reads);
    return result(readFirst, readFirst ? `${file} was read before the first edit` : `the first edit came before reading ${file}`);
  },
};

export function runChecks(specs, snapshot) {
  return specs.map((spec) => {
    const check = checks[spec.type];
    if (!check) throw new Error(`unknown check type ${spec.type}`);
    return { type: spec.type, ...check(spec, snapshot) };
  });
}

export const checkTypes = Object.keys(checks);
