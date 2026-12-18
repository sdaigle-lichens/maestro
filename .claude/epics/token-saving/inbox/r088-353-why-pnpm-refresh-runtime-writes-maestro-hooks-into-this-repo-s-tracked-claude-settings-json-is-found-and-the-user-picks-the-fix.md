# Report r088: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md

- Task: 353-why-pnpm-refresh-runtime-writes-maestro-hooks-into-this-repo-s-tracked-claude-settings-json-is-found-and-the-user-picks-the-fix.md
- Written: 2026-12-18T20:29:50.637Z
- From session: token-saving-353

# Task 353: done report

Outcome: done. Option (a) built, the user's choice via q016. Commit 03c1829221abe13a5f744c7fb50eeae499f59bcf on task-353 (base c01309b3).

## Confirmed cause (with evidence)
1. **All-or-nothing hook delivery (confirmed, deliberate published behaviour).** `apps/maestro/src/core/hook-delivery.ts:12-13, 119-123`: one hook the installed plugin copy does not deliver puts the whole project on the project form. Then `plugins/maestro/scripts/maestro-install.js:1585-1593` and `addMissingHooks` (926-932) write every Maestro hook into .claude/settings.json. Task 348 (a83e0e14) added `maestro-next-action` and bumped the plugin 0.16.119 -> 0.16.120, so a host plugin at <= 0.16.119 triggers it. Reproduced in a throwaway HOME: a full copy wrote 0 hooks; a copy missing next-action wrote 26 (the ticket said 29; the branch writes 26).
2. **Worktree vs a project-scope record (real, conditional).** `recordedInstall` (`protected-plugin.ts:271`) keeps the first record; its comment at 260 says "the last one". A project-scope entry for main listed before the user entry makes `hook-delivery.ts:104-109` refuse every worktree. Reproduced; the host's record order could not be read from the container.

## Built (option a)
- `scripts/refresh-runtime.mjs`: `stripMaestroHooks` runs after the install step, using the plugin's existing `removeMaestroHooks`, and prints the removed ids and hookDelivery's reason. It rewrites only when something was removed (idempotent) and leaves settings.local.json alone. `refresh(root, run, env)`.
- Unit tests (`apps/maestro/test/core/refresh-runtime-script.test.ts`, through the injectable runner and the env/HOME inputs): cause 1, cause 2, a plugin-form control and the no-settings no-op. Each strip case asserts that no Maestro hooks remain, the deny/channel rules land, the retired hook is removed, the project's own hook is kept, and a second run is byte-identical. The existing "returns 0" test now runs on a temp root.
- Docs: the .claude/rules/plugin-publishing.md refresh bullet, installing-maestro v3.45 and updating-maestro v2.32 (including the recordedInstall first-entry trap).
- No plugin file change and no plugin.json bump. No version rule applies: nothing under plugins/ changed.

## Verified
- Run on 03c18292's tree: vitest refresh-runtime-script.test.ts 11/11, plus install.test.ts and refresh-checkout-seeds-171.test.ts 125/125 across 3 files, and lint/format of the touched files. All green.
- Full verification left to the landing (the `tested` run in the merge turn).
- Optional host check: not run.

## Findings and suggested follow-ups
- Post-mortem p035: the hand-back parser reads async subagents' HANDOFF labels with a trailing '</result>', which forced manual routing three times (backend near-miss; test and scribe NO ROUTE).
- The recordedInstall code/comment mismatch (first vs last record) is a plugin-side fix worth its own ticket, with a plugin.json bump.
- CLAUDE.md line 16 ("merges the settings hooks") is now slightly loose; left unchanged without a user request.
- The route from backend PARTIAL to @test passed over the manager review; it was run anyway, before @test (m015 on-track).
