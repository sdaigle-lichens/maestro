# Manager review, task 424, round 1 (direction brief)

## Goal
Block key-shaped values at commit time with a git hook, scan the tree and the branch's commits in verification, and check plugin version bumps with a script.

## Deviations
- None from the ticket's scope. Nothing under plugins/ changed.
- The builder added two helper scripts: scripts/verify-base.mjs (the shared base: PR base in CI, the push's previous commit, origin/<default> on the default branch, otherwise the local default branch) and scripts/secret-scan-verify.mjs (tree mode + range mode + the install notice, called from the root lint script).
- Tree mode reads HEAD and its allowlist, so lint fails on this worktree until the change is committed. This follows the ticket ("from the checked-out tree's commit").

## Decisions
- The notice is written to the MAESTRO_VERIFY_NOTICE path when that is set, otherwise to stderr. It is absent with CI set or MAESTRO_WORKER_RUNTIME=docker.
- The installer refuses when core.hooksPath is set, in a Docker worker, or when the default branch has no scan. A foreign pre-commit is kept and the installer prints the line to add to it.
- The allowlist is JSON: exact file, rule and reason only. No globs, and a malformed file fails with exit 2.
- One false alarm on this repo: apps/maestro/test/core/approval-guard-231.test.ts:62 private-key (a PEM header stub with no key material). It is cleared by an allowlist entry.

## Touches
.githooks/secret-scan.mjs, .githooks/secret-scan-allowlist.json, .githooks/install-git-hooks.mjs, scripts/verify-base.mjs, scripts/plugin-version-check.mjs, scripts/secret-scan-verify.mjs, package.json (lint), justfile (install-git-hooks), turbo.json, .github/workflows/verify.yml, guard-design/guarded-files.txt, .claude/rules/plugin-publishing.md.

## Sibling impact
- Root lint now runs the scan and the version check on every just verify and in CI.
- A plugin change without a bump now fails at the landing.

## Questions
- None. The tests under apps/maestro/test/core/ are not written yet. They come in the @test step, including the hook and installer end to end (the builder could not commit in /tmp repos under this session's gates).
