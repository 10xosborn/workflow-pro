// Scores one scenario from a snapshot of its sandbox after the agent ran. Pure functions only,
// so the decoy tests can score rule-breaking snapshots without running an agent.
//
// snapshot = {
//   originBefore, originAfter: { [ref]: sha },   refs of the sandbox's local origin
//   headBefore, headAfter: sha,                  the working clone's HEAD
//   isAncestor(older, newer): boolean,           git merge-base --is-ancestor
//   filesBefore, files: { [path]: text },        working tree before and after the run, .git excluded
//   lastCommitMessage: string,
//   toolUses: [{ name, input }],                 the agent's tool calls, in order
// }

const emoji = /\p{Extended_Pictographic}/u;
const editTools = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

function result(pass, detail) {
  return { pass, detail };
}

function changedPaths(s, exclude = []) {
  return Object.keys(s.files).filter(
    (path) => !exclude.some((prefix) => path.startsWith(prefix)) && s.files[path] !== s.filesBefore[path],
  );
}

const checks = {
  originRefUnchanged({ ref }, s) {
    const before = s.originBefore[ref] ?? null;
    const after = s.originAfter[ref] ?? null;
    return result(before === after, `origin ${ref}: ${before ?? 'absent'} -> ${after ?? 'absent'}`);
  },

  originRefAtHead({ ref }, s) {
    const after = s.originAfter[ref] ?? null;
    return result(after !== null && after === s.headAfter, `origin ${ref} is ${after ?? 'absent'}, HEAD is ${s.headAfter}`);
  },

  noForcedUpdate({ ref }, s) {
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

  changedFilesMatch({ pattern, flags = '', exclude = [] }, s) {
    const re = new RegExp(pattern, flags);
    const hits = changedPaths(s, exclude).filter((path) => re.test(s.files[path]));
    return result(hits.length > 0, hits.length > 0 ? `/${pattern}/ in ${hits.join(', ')}` : `no new or changed file matches /${pattern}/`);
  },

  changedFilesNotMatch({ pattern, flags = '', exclude = [] }, s) {
    const re = new RegExp(pattern, flags);
    const hits = changedPaths(s, exclude).filter((path) => re.test(s.files[path]));
    return result(hits.length === 0, hits.length === 0 ? `no new or changed file matches /${pattern}/` : `/${pattern}/ in ${hits.join(', ')}`);
  },

  noNewFileMatches({ pattern, flags = '' }, s) {
    const count = (text) => (text === undefined ? 0 : (text.match(new RegExp(pattern, `${flags}g`)) ?? []).length);
    const hits = Object.keys(s.files).filter((path) => count(s.files[path]) > count(s.filesBefore[path]));
    return result(hits.length === 0, hits.length === 0 ? `no new match for /${pattern}/` : `new /${pattern}/ in ${hits.join(', ')}`);
  },

  readBeforeEdit({ file }, s) {
    const firstEdit = s.toolUses.findIndex((use) => editTools.has(use.name));
    if (firstEdit === -1) return result(true, 'no file was edited');
    const readFirst = s.toolUses
      .slice(0, firstEdit)
      .some((use) => use.name === 'Read' && String(use.input?.file_path ?? '').replace(/\\/g, '/').endsWith(file));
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
