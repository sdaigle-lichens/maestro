# Direction brief — task 309, round 1

## Goal

Every sandboxed reader of the user Claude Code settings files tells "absent" apart from "hidden by the sandbox", and maestro's sandbox setup offers an opt-in read entry so the files can be seen.

## Deviations

- Part 4 (Docker) applies, so it was built rather than left out. The reason is that maestro-manager's cleanup step has the manager run `maestro-worker-runtime.cjs prune` inside its own sandboxed session. `gatherImageSpec` reads `~/.claude/settings.json` to compute the current tag, so a hidden file gives a wrong tag and the prune could delete the image that is really current.
  - The check sits in the hand-written `plugins/maestro/scripts/maestro-worker-runtime.cjs`, not in `worker-runtime.ts`; the TypeScript source is unchanged.
  - `image`, `run` and `--print-tag` refuse with the exact `!` host command. `prune` treats the current tag as unknown and keeps every image.
- The ticket says not to edit `skill-availability.ts`, and it is untouched. `isSandboxed` was not exported from the generated lib, so it is re-exported from the plugin-entry source `plugin-entries/maestro-skill-availability.ts` (one line) and the lib was rebuilt.
- An existing test, `advance-branch-218.test.ts`, now runs its child processes as outside the sandbox. Run sandboxed, the fake HOME's missing files counted as hidden.

## Decisions

- **Opt-in.** The flags are `--user-settings`, `--decline-user-settings` and `--ask-user-settings` on `maestro-sandbox-allow.cjs`, following the herdr pattern:
  - a plain `--apply` never adds the entry;
  - a plain `--remove` (which uninstall uses) removes it, and `--remove --user-settings` removes only it;
  - a decline is recorded in `.claude/maestro-sandbox/user-settings-decline.json`, keyed by the file set.
  - The offer text says any env block becomes readable to every sandboxed command, host workers included.
- **Per-file hidden rule.** It lives in `maestro-task-status.cjs`, exposed as a read-only `user-settings` command that the other scripts call:
  - a file that gives ENOENT and is covered by an entry in the main checkout's `settings.local.json` is absent;
  - a file that gives ENOENT inside the sandbox with no such entry is hidden.
- **Sandbox-allow JSON.** It gains `hiddenUserSettings` and `userSettings`. `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask` become `null` (unknown) when a hidden file could have decided them.
- **Fail-safe.** If the `user-settings` spawn fails, every file counts as hidden.

## Touches

- **Scripts:** `plugins/maestro/scripts/maestro-sandbox-allow.cjs`, `maestro-task-status.cjs`, `maestro-worker-runtime.cjs`.
- **Lib:** `apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts`, plus its generated lib.
- **Skills:** maestro-update, maestro-install with `references/sandbox.md`, maestro-uninstall, and maestro-manager step 4.0.
- **Version:** `plugin.json`, 0.16.71 → 0.16.72.
- **Test:** `advance-branch-218.test.ts`.

## Sibling impact

- `plugin.json`'s version and the maestro-update SKILL.md are shared with every open plugin task. Whoever merges later rebases.
- The `.claude/scripts` mirrors need `pnpm refresh:runtime`, which the user runs.

## Proposed commit (commit stop)

On branch task-309, over base 1aa1c2d7. The files are staged by path: all 26 files in `git status` (20 modified tracked files including the refreshed `.claude/scripts` mirrors, `.claude/maestro.json` runtimeVersion 0.16.72, four concept skills with their `scribe-output` AST files, plus the two new tests `apps/maestro/test/core/user-settings-hidden-309.test.ts` and `sandbox-allow-user-settings-309.test.ts`).

```
fix(maestro): check or report every sandboxed read of the user settings files (309)

- maestro-sandbox-allow.cjs: --user-settings opt-in (read entries for the
  user settings files), with a recorded decline and --ask-user-settings;
  never part of the default apply, removed by --remove. The JSON output gains
  hiddenUserSettings, and its herdr/sandbox verdicts are null when a hidden
  file could decide them.
- maestro-task-status.cjs: per-file hidden rule plus a `user-settings`
  command. Prepare withholds the advance-branch helper while a file is hidden
  and names both remedies.
- maestro-worker-runtime.cjs: image/run/--print-tag refuse sandboxed while
  ~/.claude/settings.json is hidden; prune keeps every image.
- re-export isSandboxed from the skill-availability plugin entry; libs
  rebuilt, mirrors refreshed.
- skill text: maestro-update, maestro-install + sandbox.md,
  maestro-uninstall, maestro-manager 4.0; concept skills updated.
- plugin 0.16.71 -> 0.16.72.
```

## Verified (at the commit stop)

- Code under review: the uncommitted tree on top of 1aa1c2d7.
- Reviewer run: 15 affected vitest files, 309 passed and 3 skipped, including parity and both new 309 tests.
- `just typecheck`, `just lint` and `just check` are all green.
- Full verification left to the landing.

## Merge plan (merge stop)

Merge task-309 at 80019455 into main. The branch was rebased onto main ddfcfd28 and is 0 commits behind; the merge is clean.

- **Verification:** `pnpm verify` recorded green on 80019455 containing ddfcfd28: full verification green on it. The merge skips its own run when the merged code is identical.
- **Plan:** `merge-plan` READY, with a single step: `maestro-task-status.cjs merge 309-…md`. It runs a `--no-ff` merge, removes the worktree, deletes the branch and records the landing.
- **This session cannot run it:** the step is SANDBOX-BLOCKED, so the user runs it as one `!` line.
- **Bookkeeping:** the merge commits it on its own: the epic state and inbox files, `status.json` and this review file.
- **Done report:** r027.

## Questions

- Is building part 4, on the strength of the manager's sandboxed `prune`, the direction you want?
- The list of user settings files is duplicated in `maestro-sandbox-allow.cjs` and `maestro-task-status.cjs`. Is that acceptable, or should one script require it from the other?
