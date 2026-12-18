# Direction brief: task 353, round 1

## Goal
Build option (a), the user's choice (q016). `pnpm refresh:runtime` keeps Maestro hook registrations out of the tracked `.claude/settings.json`, and the installer's other settings edits still land.

## Deviations
- The unit test is not written yet. @backend's role does not write tests, so it handed the test to @test (PARTIAL edge), with the setup it verified by hand. The route sends @test next.
- `refresh()` gained a third parameter, `env` (defaults to `process.env`), so a test can set HOME for hook delivery. The ticket asks for tests through these inputs.

## Decisions
- The strip runs after the install step with the plugin's existing `removeMaestroHooks`, required from the freshly built `maestro-skill-availability.cjs`. The plugin file itself is not changed.
- It rewrites the file only when something was removed, in the installer's JSON format, written atomically, so a second run leaves it byte-identical. `settings.local.json` is left alone.
- It prints the number of removed hooks, their ids, and `hookDelivery`'s reason. An unreadable or unparsable `settings.json` fails the refresh with exit 1 and skips the render step.
- Checked by hand in a throwaway HOME:
  - older plugin: 26 hooks removed;
  - project-scope entry listed first: 26 removed;
  - up-to-date plugin (control): nothing removed.
  - In all three cases the deny rules landed, the retired hook was removed, the project's own hooks were kept, and a second run left the file byte-identical.

## Touches
- `scripts/refresh-runtime.mjs` (only file changed)
- `apps/maestro/test/core/refresh-runtime-script.test.ts` (next, @test)

## Sibling impact
None. Project-side only: no plugin file, no plugin.json bump, existing install tests green (install, refresh-runtime-script, refresh-checkout-seeds-171). In a project-form case each run re-adds the 26 hooks and removes them again, so the "removed" line prints on every run. A clone with no plugin installed also loses its hooks; that is the accepted cost.

## Questions
None.

## Verified
- Commit: none yet. The work is uncommitted in the worktree on base c01309b3.
- Ran: format and lint of the script, plus vitest on install.test.ts, refresh-runtime-script.test.ts and refresh-checkout-seeds-171.test.ts. Result: pass.
- Full verification left to the landing.

---

# Commit stop

## Changed
- `scripts/refresh-runtime.mjs`: adds `stripMaestroHooks`, and `refresh(root, run, env)` takes an env argument.
- `apps/maestro/test/core/refresh-runtime-script.test.ts`: four new tests (cause 1, cause 2, a plugin-form control, and the no-settings no-op). The existing test now runs on a temp root.
- `.claude/rules/plugin-publishing.md`: the refresh bullet now mentions the strip. This is a **rules change, which needs the user's answer**.
- `.claude/skills/installing-maestro/SKILL.md` (v3.45) and `.claude/skills/updating-maestro/SKILL.md` (v2.32), plus their scribe-output AST stamps. These are **skills changes, which need the user's answer**.
- Nothing under `plugins/` changed and there is no plugin.json bump.

## Did
- @backend: confirmed the cause (Step 1), then built option (a) after q016.
- Manager review m015: on-track.
- @test: wrote the unit tests for both causes.
- @scribe: updated the rule line and the two skills, and documented the `recordedInstall` first-entry trap.

## Deviations from the ticket
None. CLAUDE.md line 16 ("merges the settings hooks") is left unchanged, on purpose.

## Verified
- Commit: the tree on top of base c01309b3; the commit is not made yet.
- Ran: vitest on refresh-runtime-script.test.ts (11/11), and together with install.test.ts and refresh-checkout-seeds-171.test.ts (125/125, 3 files), plus lint and format of the touched files. All green.
- Full verification left to the landing (the `tested` run in the merge turn).
- Optional host check: not run.

## Proposed commit message
```
fix(refresh): keep Maestro hook registrations out of tracked settings.json (353)

pnpm refresh:runtime now strips Maestro hook registrations from .claude/settings.json
after the install step (plugin's removeMaestroHooks, unchanged), printing the removed
ids and hookDelivery's reason; permission rules, retired-hook removal and plugin-hook
migration still land. Cause: all-or-nothing hook delivery falls back to the project
form when the installed plugin lacks a branch hook (348's maestro-next-action), or
when a project-scope record for another path is listed first. Option (a), user's
choice via q016. Unit tests cover both causes; docs updated. No plugin file change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

# Commit stop 2 (manager follow-up 1)

## Changed
- `CLAUDE.md` line 16 only. This is a **CLAUDE.md change: it needs the user's answer**.
  - before: "rendered orchestrator's HANDOFFS and STEPS, the settings hooks) run `pnpm refresh:runtime`"
  - after: "rendered orchestrator's HANDOFFS and STEPS, the settings merge, then Maestro hook registrations kept out of the tracked `.claude/settings.json`) run `pnpm refresh:runtime`"

## Verified
- Base commit 03c1829221abe13a5f744c7fb50eeae499f59bcf (task-353). Doc-only change; no test is affected.
- Full verification left to the landing.

## Proposed commit message
```
docs(claude-md): note refresh:runtime keeps Maestro hooks out of settings.json (353)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

---

# Commit stop 3 (merge turn, step 2)

The current branch commit is 17825a9ebf3ed425a321b2b50727906e306cee11 (03c18292 fix + 17825a9e CLAUDE.md line, on c01309b3). Requesting the commit approval for this commit, as the merge turn requires, before:
- running `git -C /Users/samueldaigle/Documents/gits/maestro-task-353 merge ca98ab834668f806bd2fbfffb5565150e787c9c8`;
- then `tested --base ca98ab83` (full suite).

No new changes since the two approved commits.

## Verified
- Affected tests green earlier (11/11; 125/125 across 3 files).
- Full verification left to the landing (the `tested` run that follows).

---

# Merge stop

## Merge plan
- Merge task-353 at b920a632250fc6c891c13e4dafd944f620579f4a into the default branch, on the host. This is the merge of c01309b3 + 03c18292 (fix) + 17825a9e (CLAUDE.md) with the handed base ca98ab83, a clean merge of bookkeeping only.
- The host runs `merge`. No project command runs on the host. The branch changes host-run files (.claude/rules/plugin-publishing.md, .claude/skills/installing-maestro, .claude/skills/updating-maestro, CLAUDE.md), so **the merge needs the user's recorded answer for this commit**.
- No version rule applies: nothing under plugins/ changed, so there is no plugin.json bump.

## Verified
- Commit b920a632250fc6c891c13e4dafd944f620579f4a: `tested --base ca98ab83` ran `pnpm verify`, exit 0, VERIFY PASSED, recorded GREEN. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T204512.log.
- Full verification green on it.
