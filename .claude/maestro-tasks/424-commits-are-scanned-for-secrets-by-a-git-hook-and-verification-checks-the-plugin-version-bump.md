# Commits are scanned for secrets by a git hook, and verification checks the plugin version bump

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Goal: nothing that looks like a secret is committed to this repository, and a missing plugin version bump is caught by a script instead of by an agent. This is code (Node scripts, a git hook, tests, CI), plus a short edit of one project rule. It is for this repository only: nothing under the published plugins changes, so no version bump is needed.

**1. Secret scan.** One Node script with no dependency, kept in a tracked `.githooks/` folder (the merge check for files that run on the host already covers that folder). `core.hooksPath` stays unset: setting it would stop Maestro from installing its `reference-transaction` guard. No Husky, no lefthook. Three modes:
- staged: reads the staged content from the git index, not the working copy;
- tree: reads every tracked file;
- range: reads the lines added by each commit since a base, so a secret added and later deleted is still found.

It detects strict shapes of well-known credentials (private key blocks; AWS, GitHub, GitLab, Anthropic, OpenAI, Slack, Google, npm and Stripe tokens) and forbidden file names (dot-env files except example, sample, template and dist; private key files; credential files). No entropy rules: false alarms would stall autonomous work. It is silent with exit 0 when clean. When it blocks, it prints file, line and rule name for each finding, never the value, and one line saying how to fix it. It never suggests skipping the hook. For a real secret in an earlier commit, the message says that deleting it is not enough: stop, tell the user, and replace the credential. The scan holds nothing specific to this repository (no paths, names or fixtures of its own): those go in the allowlist, because a later task may ship the scan to every Maestro project.

**2. Allowlist.** A tracked file in `.githooks/` names exact file and rule pairs for harmless fixtures, each with a reason. It is only ever read as data: from the staged content in staged mode, from the checked-out tree's commit in tree mode, and from the tip of the range in range mode, so a later commit can clear a harmless earlier finding without rewriting history.

**3. Hook and installer.** An installer, also in `.githooks/` and run by a just recipe, writes a `pre-commit` hook and a self-contained copy of the scan into the repository's own git hooks folder. The hook runs that copy, so a commit never runs code from a worktree. The installer takes the scan from the default branch's committed content, never from the current worktree. It marks its files, refreshes its own copies, never overwrites a `pre-commit` hook it did not write, and leaves the `reference-transaction` hook alone. If the scan crashes, the commit is refused.

**4. Verification.** Tree mode, range mode and the plugin version check run in the root lint script, outside Turbo's cache, so `just verify` and CI both run them. When the hook is missing, or its installed copy differs from the default branch's version, verification prints one line with the install command and does not fail. That line goes through `MAESTRO_VERIFY_NOTICE` when it is set, because `just verify` hides ordinary output on success. It is skipped in CI and in a Docker worker, whose git hooks folder is read-only.

**5. Plugin version check.** The merge base decides whether a branch changed a plugin folder; if it did, that plugin's `plugin.json` version must be higher than the one at the default branch's tip. The default branch is the local one on a machine and the pull request's base in CI. On a push to the default branch, compare with the commit it had before the push; locally on the default branch, with its origin copy when that exists. Range mode uses the same base. When the base is not available, say so, and fail in CI. The CI checkout fetches enough history for this.

**6. Shorter rule.** In the project's plugin publishing rule, replace what the version check now enforces with one line naming the check, and keep the choice between minor and patch.

Out of scope: installing the scan in other projects through the Maestro install or update (planned later, once it has proven itself here); a commit message format check (git's merge subjects and Maestro's own commits do not share one format); the landing skills, which ship to projects without these checks; a new line in CLAUDE.md (the user chose to leave it out); a new check for stale generated plugin libs, already covered by the parity test and CI.

The done report tells the user two things to do after the merge: run the install recipe once (the installer reads the default branch, so it works only after the merge), and check whether GitHub secret scanning push protection is available for this repository, then turn it on. It also lists every false alarm the scan raised on this repository and how each was cleared, to help decide when the scan is ready for other projects.

## Acceptance criteria

- [ ] A commit that stages a key-shaped value is refused, naming file, line and rule and never the value; the same content only in the working copy does not block.
- [ ] A clean commit prints nothing from the hook, and a crash of the scan refuses the commit.
- [ ] The hook works in the main checkout and in a linked worktree (tested in temporary repositories), and needs only Node and git.
- [ ] A commit in a worktree whose scan script was changed still runs the installed copy, and installing from that worktree does not install the changed version.
- [ ] The installer keeps a foreign pre-commit hook and the reference-transaction hook byte for byte, and a second run changes nothing.
- [ ] Range mode finds a secret that was added in one commit and deleted in a later one, and accepts a fixture that a later commit adds to the allowlist.
- [ ] Tree mode passes on the current repository, with an allowlist limited to exact file and rule pairs, each with a reason.
- [ ] The scan script contains no path, name or fixture specific to this repository; those are only in the allowlist.
- [ ] The version check fails for a plugin change without a bump and for a version equal to the default branch's, and passes with a higher one.
- [ ] The version check passes for a branch that is behind the default branch and did not touch the plugin.
- [ ] On the default branch, the version check catches a plugin merge without a bump that is followed by a landing record commit; a missing base fails in CI with a clear message.
- [ ] A passing `just verify` shows the notice when the hook is missing or outdated; the notice is absent in CI and in a Docker worker.
- [ ] The tests run as part of the unit suite, and changing one of the new scripts invalidates the cached test result.
- [ ] The new scan, allowlist, installer and version check are listed in the guarded files list.
- [ ] `just verify` passes at the landing.
- [ ] The done report lists the false alarms found on this repository and how each was cleared.

## Touched surfaces

- .githooks/ (new: scan, allowlist, installer)
- scripts/ (new: plugin version check)
- apps/maestro/test/core/ (new tests)
- package.json (lint script)
- turbo.json (test inputs)
- justfile (install recipe)
- .github/workflows/verify.yml (fetch depth, base commit)
- .claude/rules/plugin-publishing.md
- .claude/skills/guard-design/guarded-files.txt
- No change under plugins/, so no version bump and no generated libs

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-28T17:11:23.576Z)

Question:

> # Task 424: @test blocked by the commit gate
>
> blocked: @test (HANDOFF: blocked, no code defect found).
> Done: 3 new test files, 136 tests pass (secret-scan-424, secret-hook-424, plugin-version-424). Typecheck is green on 98a90d1c plus the uncommitted change.
> Not written or run: the hook acceptance cases that need a real `git commit`, all in throwaway repos under /tmp: a commit is refused for a staged secret, a clean commit is silent, a scan crash refuses the commit, and a commit in a linked worktree with a changed scan runs the installed copy.
> Cause: this session's landing gate refused the REPL script that runs `git commit` ("no matching approval ... stop commit"), even though it targets /tmp repos and not the task branch. The agent did not work around it.
>
> What the agent says must be done: the user approves the commit stop (or otherwise allows `git commit` in throwaway /tmp test repos), then the same test agent is resumed to write and run those cases.
>
> Options:
> 1. The user allows `git commit` in throwaway /tmp test repos for this task (this touches a guard, so it needs the user), then I resume @test. This is my pick.
> 2. Leave these 4 cases unwritten. The done report lists them as not covered, and 3 acceptance criteria stay unproven.
> 3. Commit the task branch first (commit stop approval), then resume @test, in case the gate keys on the worktree's state.
>
> If unanswered: I wait. I do not continue to @reviewer with acceptance criteria unproven.

Answer:

> Relayed from the user, who was asked this question in the manager session: yes, through the test files only. Resume @test. It writes the 4 missing hook cases in this task's own test files under apps/maestro/test/core/, making real `git commit`s only in throwaway repos under the temp folder, and runs them with the usual vitest command for those files. No REPL or ad-hoc script that runs `git commit`, and no change to the guard. If the guard refuses the vitest run too, stop and send a new question; do not try another way. This is not a commit approval: the task branch's commit stop and the merge stop are unchanged.

### q002 (2026-12-28T17:41:41.762Z)

Question:

> # Task 424: @test blocked again by the commit gate (after q001)
>
> blocked: @test (HANDOFF: blocked, no code defect found).
> Following q001, @test tried to create apps/maestro/test/core/secret-hook-commit-424.test.ts. The REPL landing gate refused the script that writes the file, because the file's text contains a literal `git commit` and there is no approval record for a "commit" stop. Nothing was written and vitest never ran. As q001 said, the agent tried no other way.
> Still green: 136 tests in secret-scan-424, secret-hook-424 and plugin-version-424; lint clean; typecheck exit 0.
> Not covered: the 4 hook cases (a staged secret refuses the commit, a clean commit is silent, a scan crash refuses the commit, a linked worktree runs the installed copy).
>
> The gate judges script text, so writing any test that commits trips it, whatever the target folder.
>
> Options:
> 1. The user records a "commit" approval that clears the gate for this session's test writes (needs the user; this touches a guard), then I resume @test.
> 2. The user writes the test file on the host (@test can hand over its exact content), then @test runs vitest here.
> 3. Leave the 4 cases out. The done report lists them as not covered, and 3 acceptance criteria stay unproven; continue to @reviewer. Before merging, the hook is proven by hand once on the host after the install recipe runs.
>
> My pick: 2, or 1 if the user prefers.
> If unanswered: I wait.

Answer:

> Relayed from the user, asked in the manager session: yes, for this one file. Resume @test. It creates apps/maestro/test/core/secret-hook-commit-424.test.ts with the Write tool called directly (not from a REPL script, not through a shell), holding the 4 missing hook cases with real commits only in throwaway repos under the temp folder, then runs it with the usual vitest command. Fixes to that same file use Write or Edit directly too. If @test has no direct Write tool, or the guard refuses the write or the run, stop trying: no rewording of the text to pass the guard, no other route. Then send a new question saying which of the two happened, with the refusal text verbatim; the fallback is that the user adds the file. This is not a commit approval: the task branch's commit stop and the merge stop are unchanged.

### q003 (2026-12-28T17:46:21.579Z)

Question:

> # Task 424: @test blocked a third time (after q002)
>
> Which of the two happened: @test has no direct Write tool. In this session its only tools are REPL and Poll. So it did not create apps/maestro/test/core/secret-hook-commit-424.test.ts, and ran nothing. As q002 said, it took no other route.
>
> The last refusal (the REPL write attempt before q002), verbatim:
> "Maestro landing gate: No matching approval: no approval record exists for this stop yet. Do not ask the user. Run `node .claude/scripts/maestro-epic.cjs approval-request --task "424-commits-are-scanned-for-secrets-by-a-git-hook-and-verification-checks-the-plugin-version-bump.md" --stop "commit" --commit <sha> --file <the round's review or report file>` to request the manager's approval for the "commit" stop, wait for its [manager message] reply, then run the approval check again."
>
> Still green: 136 tests in secret-scan-424, secret-hook-424 and plugin-version-424; lint clean; typecheck exit 0. Nothing committed.
>
> Per q002 the fallback is that the user adds the file. Options:
> 1. The user adds apps/maestro/test/core/secret-hook-commit-424.test.ts in this worktree (/Users/samuel-d/Documents/gits/maestro-task-424) on the host. If the user wants, @test can first put the content in a side note under .claude/maestro-tasks/notes/, phrased so it trips nothing. Then I resume @test to run it with vitest.
> 2. Leave the 4 cases out: the done report lists them as not covered (3 acceptance criteria unproven), the hook is checked by hand on the host after the install recipe runs, and the run continues to @reviewer.
>
> My pick: 1.
> If unanswered: I wait.

Answer:

> Relayed from the user, asked in the manager session: option 1. The file now exists: apps/maestro/test/core/secret-hook-commit-424.test.ts in this worktree, written on the host by a test agent of the manager session, at the user's choice. It was NOT run or linted there. Resume @test: run it with the usual vitest command and lint it with the targeted lint command. The file is now this task's own: @test and @reviewer judge it like any other test. A small fix goes through tools.Edit only if the guard lets it through; if the guard refuses, send a question with the exact edit. Do not reword text to pass the guard. Doubt from its author, for @test and @reviewer to settle against the task: when the scan dies on an uncaught throw it exits 1, so the hook takes the findings path and prints no "could not run" line; the commit is still refused. This is not a commit approval: the commit and merge stops are unchanged.
