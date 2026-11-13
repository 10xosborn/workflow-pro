// Commits and PRs credit only the owner (CLAUDE.md, "Git"): no Co-Authored-By trailer, no
// "Generated with Claude Code" footer, no Claude session link. Skill templates add these lines and
// the commit-msg hook only cleans commits, so CI runs this on every PR with the PR's body and base.
// Value: protects=a PR's body and commits carry no credit line; fails_when=a template's footer or
// trailer reaches GitHub; why_new=nothing checked PR bodies; seam=none; no_claim=PR comments and
// edits made after CI ran (the body as the PR event carried it)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';

// A credit line, not a mention of one: a Co-authored-by trailer, any other "-by:" trailer naming
// Claude or Anthropic, a "Generated with Claude Code" footer, the footer's link on its own line,
// or a Claude session link. Text that describes the rule, like this comment, is fine.
const credit =
  /^\s*co-authored-by:|^\s*[\w-]+-by:.*\b(claude|anthropic)\b|^\W*generated (with|by) \[?claude code|^\W*https?:\/\/claude\.com\/claude-code\W*$|claude\.ai\/code\/session/im;

describe('owner-only credit', () => {
  it('recognises each credit line the rule names, and not text about them', () => {
    for (const line of [
      'Co-authored-by: Pat <pat@example.com>',
      '\u{1F916} Generated with [Claude Code](https://claude.com/claude-code)',
      'Generated with Claude Code',
      'https://claude.com/claude-code',
      'https://claude.ai/code/session_123',
      'Reviewed-by: Claude <noreply@anthropic.com>',
    ]) {
      assert.match(line, credit);
    }
    for (const line of [
      'docs: credit the owner',
      'chore: let Claude Code push its branches without asking',
      "- The credit check also matches Claude Code's PR footer, its claude.com link and the noreply@anthropic.com address",
      '- The commit-msg hook strips Co-Authored-By trailers and "Generated with Claude Code" lines.',
    ]) {
      assert.doesNotMatch(line, credit);
    }
  });

  it('finds no credit line in the PR body', { skip: process.env.PR_BODY === undefined && 'runs in CI on pull requests' }, () => {
    assert.doesNotMatch(process.env.PR_BODY, credit);
  });

  it('finds no credit line in the commits on the branch', { skip: !process.env.BASE_SHA && 'runs in CI on pull requests' }, () => {
    const log = execFileSync('git', ['log', '--format=%h %s%n%B%x00', `${process.env.BASE_SHA}..HEAD`], { encoding: 'utf8' });
    const flagged = log.split('\0').filter((entry) => credit.test(entry)).map((entry) => entry.trim().split('\n')[0]);
    assert.deepEqual(flagged, [], 'commits with a credit line');
  });

  // Value: protects=every commit on the branch is authored by the owner, and none names Claude or
  // Anthropic as author or committer; fails_when=a commit made with --author, or under another git
  // identity, reaches a PR with a clean message; why_new=the tests above read messages only;
  // seam=none; no_claim=the merge commit GitHub adds to test the PR (merges are skipped)
  it('finds only the owner as author of the commits on the branch', { skip: !process.env.BASE_SHA && 'runs in CI on pull requests' }, () => {
    const log = execFileSync('git', ['log', '--no-merges', '--format=%h%x09%an <%ae>%x09%cn <%ce>', `${process.env.BASE_SHA}..HEAD`], { encoding: 'utf8' });
    const flagged = log.split('\n').filter(Boolean).filter((line) => {
      const [, author, committer] = line.split('\t');
      return !author.startsWith('10xosborn <') || /claude|anthropic/i.test(`${author} ${committer}`);
    });
    assert.deepEqual(flagged, [], 'commits by someone other than the owner');
  });
});
