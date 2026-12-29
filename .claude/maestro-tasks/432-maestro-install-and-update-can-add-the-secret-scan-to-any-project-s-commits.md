# Maestro install and update can add the secret scan to any project's commits

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Goal: a project that uses Maestro can have the secret scan this repository already uses: a git pre-commit hook that refuses a commit holding something that looks like a secret, with no agent work and no output when clean. This is code (plugin scripts, core TypeScript, the installer and uninstaller of both the terminal and the app, tests), user-facing messages in that code, the published install, update and uninstall skills, regenerated plugin libs, a plugin version bump and the developer docs on installing.

**1. One source.** The scan and its hook installer move into the published plugin and become the only copy. This repository then uses the plugin's version like any other project: its own installer goes away, its install recipe calls the shared one, and its verification (tree and range modes, the hook notice) keeps working with the moved scan. The scan's rules, messages and three modes do not change. The published files hold nothing specific to this repository. The helper that finds the default branch, which the base for range mode and the version check also use, stays in a module of this repository. Here the notice compares the installed hook with what an install would write now (the protected plugin copy); when that copy cannot be determined, as in a sandbox that hides the user settings, it only checks that Maestro's hook is present.

**2. A choice, asked once.** A boolean setting in the project's Maestro config, `secret_scan`. An interactive install, and the first interactive update of a project that has no value, ask one question (recommended answer: yes). The question and the skills say what the hook does not cover: commits made with `--no-verify`, merges, and commits Maestro itself makes with hooks off during a Docker landing. An installer flag records the answer and applies it in the same run, so nobody edits the config by hand; the update skill uses the same flag when the user asks to change the choice later (no switch in the app). No value or a non-interactive run installs nothing. With the setting on, every install or update writes the hook or refreshes it; with it off, nothing is written. Turning the setting off does not remove an installed hook (a session can edit that file): the output says it is still there and gives the command to remove it, which the user runs themselves. When the setting is on but this clone has no hook (a fresh clone, a second computer), the check at the start of a Maestro run says so in one line with the command, without blocking the run. That check looks for Maestro's scan copy, not for a Maestro `pre-commit` (a project with its own hook has none), and says nothing in a Docker worker or outside a git repository; without a protected copy it gives that reason instead of the command. The app follows the same setting through the same shared code and never asks.

**3. Safe source.** The hook runs a copy in the repository's own git hooks folder, taken only from the installed plugin copy that no session can write (the protected copy Maestro already resolves), never from the project, a worktree or a plugin source folder. Without a protected copy, nothing is written and the output says why. The installed files carry the plugin version; an older plugin never replaces a newer installed scan, and a Maestro copy without a version counts as older. With no git repository, a git hooks folder that cannot be written (sandbox, Docker worker) or no protected copy, the hook is skipped with a one-line reason and the rest of the install succeeds.

**4. Other hooks stay as they are.** The terminal installer runs git with `core.hooksPath` forced to `/dev/null` for safety, so the project's real setting and its default hooks folder must be found another way, without weakening that protection. The project's own `pre-commit` hook is never changed. When the project has one, or sets `core.hooksPath` (Husky and similar), Maestro still writes the scan copy in the repository's default git hooks folder, changes no git config and no tracked file, and prints the one line the user can add to their own hook. That line works from a linked worktree. When the scan copy is not on this computer (a teammate without Maestro), it prints a short notice and lets the commit through; when the copy is there, a finding or a crash refuses the commit. Keep it to one simple shell line, with no other handling for people without Maestro. Maestro's `reference-transaction` hook is not touched.

**5. Existing projects.** On the first install of the hook, the scan runs once over the project's committed files and lists what it finds by file, line and rule, never the value. Findings do not stop the install. The skill explains that a real secret must be replaced by its owner, and that a harmless one goes in the allowlist, a tracked file at the same path as in this repository, only with the user's agreement.

**6. Node not on the PATH.** Git clients with a window often start hooks without the user's shell setup. The hook uses `node` from the PATH, else a real node path recorded at install time (never the app's own binary; the app keeps a valid recorded path). The recorded path does not count when checking whether the hook is current; if neither works the commit is refused with a clear message.

**7. Uninstall.** Every uninstall level removes the hook and the scan copy when they are Maestro's own, and leaves anything else byte for byte. The allowlist is user content and stays. Since worktrees and Maestro projects in subfolders of one repository share the hooks folder, the message says the hook is removed for the whole repository.

Out of scope: scanning the commit range at the landing or in CI for other projects (the user will look at a landing scan after task 431), new detection rules, entropy rules, Husky or lefthook as a dependency, changing the landing skills.

The done report lists what the user must do after the merge: update the plugin, then run the Maestro update here once so this repository's hook is replaced by the shared one.

## Acceptance criteria

- [ ] With the setting on, install and update write a working hook in a temporary repository: a commit with a key-shaped value is refused naming file, line and rule and never the value; a clean commit prints nothing; a second run changes nothing. The test runs the terminal installer with an absolute project folder, as the real command does.
- [ ] With the setting off, absent, or a non-interactive run without a value, no file in the git hooks folder changes; turning it off later keeps the hook and prints how to remove it.
- [ ] The scan copy comes only from the protected plugin copy; an older plugin does not replace a newer installed scan, and an unversioned Maestro copy is replaced.
- [ ] Without a protected copy, a git repository or a writable git hooks folder, the hook is skipped with a one-line reason and the rest of the install succeeds.
- [ ] In a fresh clone with the setting on and no hook, starting a Maestro run prints one line with the command and is not blocked. The line is absent in a Docker worker, outside a git repository, and in a project with its own hook once the scan copy is installed.
- [ ] A project's own pre-commit hook, its git config and the reference-transaction hook stay byte for byte; with a foreign hook or core.hooksPath set, the printed line, once added, refuses a commit with a secret in the main checkout and in a linked worktree, refuses when the scan crashes, and prints a notice and lets the commit through when the scan copy is absent.
- [ ] The hook works when node is missing from the PATH but the recorded node exists, and refuses with a clear message when neither works.
- [ ] The first install lists findings in already committed files without values and still installs.
- [ ] The terminal installer and the app give the same result for the same setting, checked by a test.
- [ ] Both uninstall levels remove only Maestro's own hook and scan copy, and keep the allowlist.
- [ ] This repository has one copy of the scan and one installer; its tree, range and notice checks still run in the root lint script and the existing secret scan tests pass from the new location.
- [ ] The published install, update and uninstall skills describe the question, the setting and the removal; the guarded files list and the installing docs name the new files.
- [ ] Generated plugin libs and mirrors are current, the plugin version is bumped, and the full verification is green in the one run at the landing.

## Touched surfaces

- plugins/maestro/scripts/ (scan and hook installer, new; maestro-install.js; maestro-uninstall.js)
- plugins/maestro/skills/maestro-install, maestro-update, maestro-uninstall
- apps/maestro/src/core/ (install, uninstall, config model, shared hook installer: new helper, owned by this task)
- apps/maestro/test/core/ (the 424 secret scan tests move their import paths; new tests)
- .githooks/ (installer and scan removed; allowlist stays)
- scripts/secret-scan-verify.mjs, justfile, turbo.json (test inputs)
- .claude/skills/guard-design/guarded-files.txt, .claude/skills/installing-maestro/, .claude/rules/use-just-commands.md
- plugins/maestro/.claude-plugin/plugin.json (version), plugins/maestro/scripts/lib/ (generated), .claude/scripts/ (mirrors)
- after 430 (blocked by it; this task is the live check of its reply rule); parallel OK with 429: they share only the version, generated libs and mirrors, and whoever merges second merges main, bumps again and rebuilds
- plugins/maestro/scripts/maestro-check-runtime.cjs (missing-hook line)
- scripts/verify-base.mjs (its import from the removed installer)

## Blocked by

- `430-doubts-failures-and-skipped-checks-no-longer-count-toward-the-500-character-reply-limit.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-29T13:57:55.890Z)

Question:

> # 432: host refresh needed before the commit stop
>
> Blocked: land-the-task step 5. The plugin changes are complete. This container must not run refresh:runtime (its .claude/scripts are read-only), so the mirrors are stale and test/core/parity.test.ts fails 2 tests.
>
> Ask: please have the user run this on the HOST, exactly as written:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-432 refresh:runtime
>
> Never plain `pnpm refresh:runtime`, which would refresh the main checkout.
>
> After a reply that it ran, I re-run parity.test.ts and the affected tests, then file the commit approval request (approval-request --stop commit).
> Unanswered: I wait. I won't commit with stale mirrors.

Answer:

> The user ran the refresh in the task worktree. Checked on the host: maestro-step0.cjs, maestro-check-runtime.cjs and lib/maestro-skill-availability.cjs are updated, every mirrored lib matches its source. Re-run parity.test.ts and the affected tests, then file the commit approval request. .claude/maestro.json and .claude/agent-forks.json also show as modified: say in the request what changed there and whether it belongs in the commit. Include the review result and the untested points.
