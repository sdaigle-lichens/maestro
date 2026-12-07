# maestro-update runs unattended when the maestro plugin is loaded from a local-directory marketplace, and a guard refusal of a script names the script and the failed check

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up to the task that let maestro-update's own scripts pass the approval guard from an ordinary session (merged c22d438). Observed 2026-12-07 on plugin 0.16.32 in this repository: an ordinary session running maestro-update called the plugin's sandbox-allow script by the path the skill builds from its base directory (the repository's own plugins/maestro/scripts folder, because the maestro plugin is loaded from a local-directory marketplace that points at this repository), and the approval guard refused it twice with a message saying only the epic's manager runs approve or approval-escalate. The user then ran every update step by hand. Cause, confirmed by the manager by reading the guard's shipped-script exemption and the installed-plugins record: the exemption trusts a shipped script only when the file run is itself one of the trusted places, namely the guard's own folder (the project's .claude/scripts, its parent and lib) or the installed plugin's cache folder (the installPath in ~/.claude/plugins/installed_plugins.json, e.g. ~/.claude/plugins/cache/maestro/maestro/<version>/scripts). When the plugin comes from a local-directory marketplace, the skill's base directory resolves to the marketplace's source folder, so the script run is that folder's copy, which is in neither place, and its text (which names manager-only commands as data) is judged like any other script's. Assumed, not verified: that the installer and the other maestro-update steps (rendering the orchestrator, the forked-agent review, the stale-reference and workflow-drift checks) hit the same refusal; the builder checks each step. Build: (1) the plugin's real shipped scripts, run from where maestro-update actually runs them, pass the guard from an ordinary session, including from a local-directory marketplace's source folder, without making the exemption copyable: a file a session can write must never become trusted by its name or its location alone. Decide and state the trust rule (for example: the file run must be byte-identical to the installed plugin's cache copy of the same version, or its location must be the source folder the marketplace record names, and still byte-identical to a trusted copy), and add tests for a trusted run, a modified copy in the source folder, and a same-named copy elsewhere. (2) Every maestro-update step is proven to run unattended (apart from the skill's intended questions) by a real run in a fresh ordinary session on the host. A containerized worker cannot do this run: it hands the user the exact steps, and the done report lists each step with its result, marked as the user's run. (3) When the guard refuses a script it judged as text, the refusal names the script file and says which check failed (for example: not byte-identical to a trusted shipped copy, or outside the trusted places, naming them), instead of the generic only-the-manager-runs-approve message. Includes the TypeScript change in the guard source, the generated library rebuild, the plugin hook script if it changes, any maestro-update skill wording, the maestro-architecture hooks documentation, a plugin patch version bump, the refresh of this repo's tracked copies and the parity test.

## Acceptance criteria

- [ ] Run from a local-directory marketplace's source folder, the plugin's real sandbox-allow script and installer pass the approval guard from an ordinary session; the trust rule is stated in the guard source and the hooks documentation
- [ ] A modified copy of a shipped script, in the source folder or anywhere else, is still judged as text and refused when its text would be; tests cover the trusted run, the modified copy and a same-named copy elsewhere
- [ ] A refusal of a script judged as text names the script and the failed check, and no longer reads as only the epic's manager running approve or approval-escalate
- [ ] Every maestro-update step was run unattended in a fresh ordinary session on the host (the user's run for a containerized worker), each listed with its result in the done report; any step still refused is named with its refusal
- [ ] The plugin version gets a patch bump, the generated libraries and tracked copies are current, the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts (shipped-script trust, refusal text)
- plugins/maestro/scripts/maestro-approval-guard.js and its .claude/scripts mirror, if changed
- plugins/maestro/scripts/lib/*.cjs generated libraries and .claude/scripts mirrors (shared, generated)
- apps/maestro/test/core approval-guard tests
- plugins/maestro/skills/maestro-update/SKILL.md, only if its wording changes
- .claude/skills/maestro-architecture hooks sub-concept
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- Overlaps install-update-hygiene 255 (same guard code), and all open plugin tasks of this epic (230 running, 217, 222, 225 ready) on the version and generated libraries: parallel OK, whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q004 (2026-12-07T19:04:13.255Z)

Question:

> Task 260: implementation, @test, @reviewer and @scribe are done in /Users/samueldaigle/Documents/gits/maestro-task-260 (uncommitted). The manager review was on-track and your hooks.md notes are written.
>
> Needed on the host BEFORE the commit stop, relayed to the user: ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime
>
> Why: the worker container cannot write .claude/scripts, so two tests in apps/maestro/test/core/parity.test.ts (stale mirrors of .claude/scripts/lib/maestro-epic.cjs and .claude/scripts/maestro-approval-guard.cjs) fail until it runs. Full suite is otherwise green: 6163 of 6165, lint, check and typecheck clean.
>
> Also for the user (acceptance criterion 4, their run, cannot be done in a container): after landing and merging 260 and refreshing the main checkout, update the plugin cache to 0.16.35, open a fresh ordinary session in a project that loads the maestro plugin from this repo as a local-directory marketplace, run /maestro-update, and record each step's result: sandbox-allow dry run, installer, render orchestrator, forked-agent review, stale-refs, workflow-drift.
>
> Please relay the refresh command and tell me when it has run, and whether the user's run should be listed as pending in the done report.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime on the host and said so (the user's run; output not relayed). Re-run the parity test and the full suite, then continue to the commit stop.
>
> Plugin version: 262 merged as 0.16.35, so take 0.16.36 (the host merge will also need main merged in, as 262 touched plugin.json, libs and mirrors).
>
> Acceptance criterion 4 (the unattended /maestro-update run): list it as PENDING in the done report, the user's run after the merge. It cannot be proven before the merge because it needs the plugin cache at the new version. Put the exact steps in the done report so the manager can hand them to the user.

### q005 (2026-12-07T19:09:29.287Z)

Question:

> Task 260: per your answer I bumped plugins/maestro/.claude-plugin/plugin.json to 0.16.36 in /Users/samueldaigle/Documents/gits/maestro-task-260 (uncommitted). .claude/maestro.json still records runtimeVersion 0.16.35, which only refresh:runtime updates.
>
> Needed on the host once more, relayed to the user, BEFORE the commit stop: ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime
>
> Then I re-run the parity test and the full suite (last full run before the bump: 313 files, 6123 passed, exit 0) and send the commit request with the green result. Please tell me when it has run.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime again on the host after the 0.16.36 bump and said "done" (the user's run; output not relayed). Re-run the parity test and the full suite, then send the commit request.
