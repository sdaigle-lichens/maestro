# 382: the refresh:runtime hook strip (353) and hookDelivery's applies-to branch (356)

Evidence for two decisions. Line numbers are from branch `task-382` at `ab745f05` (plugin `0.16.141`).

## (a) Why `pnpm refresh:runtime` still has Maestro hooks to strip

**Cause 1 is still live. Cause 2 was fixed by 356.**

### Cause 1: all-or-nothing hook delivery (live)

`apps/maestro/src/core/hook-delivery.ts:12-13` states the rule:

```ts
// All or nothing on purpose: a plugin that lacks one hook (an older install than the app's runtime) keeps
// the whole project on the project form, rather than splitting the hooks across two versions.
```

and `hook-delivery.ts:119-123` enforces it:

```ts
const missing = undeliveredHooks(hooksJson);
if (missing.length > 0)
  return project(`the installed maestro plugin (...) does not deliver ${missing.join(", ")}; ...`);
```

`maestro-install.js:1596-1603` passes `delivery.protected` to `mergeSettings`, and `maestro-install.js:924-931` writes every
registration when it is false (`const hooksAdded = pluginHooks ? [] : addMissingHooks(settings, other);`).

Input trace (the case 353 hit with 348's `maestro-next-action`; `refresh-runtime-script.test.ts:240` reproduces it with the real installer):

1. The installed plugin (user scope, protected, enabled) is version N. Its `hooks/hooks.json` holds every hook as of N.
2. A branch adds hook `X` to `HOOK_REGISTRATIONS` (`hook-registrations.ts`) and `plugins/maestro/hooks/hooks.json`, and bumps to N+1. Nothing installs N+1 until the branch is published and the user runs `/plugin` update.
3. `pnpm refresh:runtime` step 1 rebuilds `maestro-skill-availability.cjs`, whose `HOOK_REGISTRATIONS` now includes `X`.
4. Step 2 runs `maestro-install.js`, so `hookDelivery(root)` reads the installed N copy's `hooks.json`, and `undeliveredHooks` returns `["X"]`. The result is `protected: false`, so the install writes **all** registrations (not just `X`) into the tracked `.claude/settings.json` in `.claude/scripts` form.
5. Without the 353 strip (`scripts/refresh-runtime.mjs:64-80`, `stripMaestroHooks`), those registrations get committed.

This happens again on every branch that adds a hook. Today `hooks.json` and `HOOK_REGISTRATIONS` match on main, so the cause is dormant here, but it has not been removed. No project-side code other than the strip stops it.

### Cause 2: worktree matched to the wrong install record (fixed by 356)

- 353's commit `03c18292` named it: "...or when a project-scope record for another path is listed first."
- 356's commit `d5d430bc` ("pick the installed maestro record that applies to this project") replaced first-record selection with `installAppliesTo`, which ranks the records (`protected-plugin.ts:270-283`, `recordedInstall` `:297-308`): this project's own record, then the main checkout's project-scope record for a verified linked worktree, then the user record, then none.
- `refresh-runtime-script.test.ts:262-282` ("former cause 2 (356)") shows that a linked worktree with main's project-scope record listed first now gets the plugin form and the refresh removes nothing.

### The stale comment

`scripts/refresh-runtime.mjs:15-22` still gives cause 2 as live: "...or a project-scope install record for another path (a task worktree) makes it write all of them...". The `installing-maestro` skill and the test file already call it fixed.

### Choice (a)

- **(i) Keep the strip (project-side, no plugin bump).** Edit only the `refresh-runtime.mjs` comment so it names cause 1 alone and cites 356 for cause 2. Cost: a hook added on a branch does not run in this repo's sessions until the installed plugin is updated (the cost 353 accepted).
- **(ii) Change the published all-or-nothing rule (plugin change, patch bump, cold review: `hook-delivery.ts` is guarded).** For example: when the protected copy lacks some hooks, use the plugin form for the hooks it delivers and the project form only for the missing ones. Note: a partial rule still writes the missing hook (`X`) into `settings.json`. The task's criterion "a refresh in a worktree whose branch adds a hook still leaves no Maestro hooks in the tracked settings.json" then needs one of these as well:
  - keep the strip;
  - write the missing hooks to `settings.local.json`;
  - skip them.

  (ii) also changes behaviour for every end user's project, which (i) does not. It also undoes the reason given at `hook-delivery.ts:12-13`: hooks split across two versions.

Recommendation: (i). It is the smaller change, it fixes the only inaccuracy, and (ii) does not by itself keep `settings.json` clean.

## (b) Can hookDelivery's applies-to branch still be reached?

The branch is at `hook-delivery.ts:104-109`:

```ts
const scope = copy.scope ?? null;
// `356`: the one rule for which record applies here (`installAppliesTo`), shared with `recordedInstall`.
if (installAppliesTo({ scope, projectPath: copy.projectPath ?? null }, projectRoot) === null)
  return project(`the installed maestro plugin is a ${scope}-scope install for ..., not this project`);
```

**It cannot be reached with any fixed input. The only way to reach it is a filesystem change made during the call (a race).**

Why no fixed input reaches it:

- `copy` comes from `protectedPluginCopy(projectRoot, { env })` (`hook-delivery.ts:102`). That function gets its record from `recordedInstall(projectRoot, env)`, which keeps only records where `installAppliesTo(e, projectRoot) !== null` (`protected-plugin.ts:302-303`). It returns that record's `scope` and `projectPath` unchanged (`:452-453`). With no record that applies, it returns `{ why }` (`:398-405`), and `hook-delivery.ts:103` returns before the branch.
- The branch then calls `installAppliesTo` again, with the same `{scope, projectPath}` (both `string | null` from `maestroInstallEntries`, so `?? null` changes nothing) and the same `projectRoot`.
- `installAppliesTo` (`protected-plugin.ts:270-283`) does not read `env` and keeps no state between calls. It reads only:
  - `realPathOr(projectDir)` and `realPathOr(record.projectPath)`;
  - for the main-checkout rank, `verifiedCheckouts(recorded)` (`:793+`): the `.git` folder, `.git/worktrees/*/commondir` and the `gitdir` back-pointers, all read fresh from disk.
- So with the disk unchanged, the second call returns what the first returned, which was not null.

The reaching input I found is a race:

1. A linked worktree `W` of main checkout `M` has only `M`'s project-scope record, so it is matched at the `"main-checkout"` rank.
2. Between the two `installAppliesTo` calls (`protectedPluginCopy` also runs `sandboxWritableRoots` and reads settings files in between, which widens the gap), something on disk changes. Any of these is enough:
   - `git worktree prune` or `remove` deletes `M/.git/worktrees/W`;
   - `W/.git`'s `gitdir` pointer is rewritten;
   - a symlink in `M`'s or `W`'s path is re-pointed, so `realPathOr` resolves differently.
3. The second call returns null, and the branch returns the project form.

A unit test cannot hit this without injecting a hook between the two calls, which neither function offers. The task's rule is "add a test only if the note finds an input that reaches it". This input is a race, not a fixed input, so the recommendation is no test.

What the branch is worth:

- It fails closed (project form) only inside that race.
- The opposite race is not covered: the first call returns null and a later disk state would have matched. Nothing re-checks after `hookDelivery` returns either.
- The why-text for another project's record is already produced by `protectedPluginCopy` (`protected-plugin.ts:398-405`), so the branch adds no message the user would otherwise miss.
- Removing it means touching a guarded plugin-entries file: cold review, libs rebuild, mirror refresh and a patch bump.
- Keeping it means adding a comment to the same guarded file (still a guarded-file change for the cold review). The build drops comments: the existing `356` comment at `hook-delivery.ts:105` does not appear in `plugins/maestro/scripts/lib/maestro-skill-availability.cjs`. So a comment-only change leaves the bundle unchanged. With nothing under `plugins/` changed, no patch bump is due. Confirm this by running `pnpm --filter maestro build:plugin-libs` and checking that `git status` shows nothing changed under `plugins/`.

### Choice (b)

- **Keep as defence in depth.** Add a comment: unreachable after 356 except by a filesystem race, because `protectedPluginCopy` only returns a record `installAppliesTo` accepted; kept so that a future change to `recordedInstall`, or a caller passing a copy built elsewhere, still fails closed. No test.
- **Remove it.** Delete lines 104-109 and the `installAppliesTo` import. `recordedInstall` is then the only place the rule is applied.

Recommendation: keep it with the comment. It costs one check, and it keeps `hookDelivery` correct if `protectedPluginCopy`'s selection ever changes. Removing it changes the bundle and needs a patch bump. Keeping it with only a comment does not.

## Questions for the user

1. **Hook strip:** (i) keep the strip in `scripts/refresh-runtime.mjs` and fix its comment so it names only cause 1 (all-or-nothing delivery) as live, or (ii) change the published all-or-nothing delivery rule as a plugin change (patch bump, cold review), knowing it does not keep `settings.json` clean by itself?
2. **hookDelivery's applies-to branch** (`hook-delivery.ts:104-109`, reachable only by a filesystem race since 356): keep it as defence in depth with a comment saying so (a guarded-file edit for the cold review; the bundle does not change, so no bump), or remove it (the bundle changes, so libs rebuild, mirrors refresh and a patch bump)?

## Decisions (q043, round 2)

The user answered both questions through the epic. Both answers were the recommended option.

1. **Hook strip: (i).** The strip stays in `scripts/refresh-runtime.mjs`. Its header comment now names cause 1 (all-or-nothing delivery) as the only live cause, and says cause 2 (a worktree matched to another path's install record) was fixed by `356`. There is no plugin change and the published delivery rule is unchanged.
2. **Applies-to branch: kept.** `hook-delivery.ts` now has a comment at the branch saying it is unreachable after `356` except by a filesystem race between the two `installAppliesTo` checks, and that it is kept as defence in depth. There is no test, because the only input that reaches it is a race. `just plugin-libs` rebuilt the libs and nothing under `plugins/` changed: the build drops comments, so the libs are byte-identical. No version bump and no `refresh:runtime` are needed.
