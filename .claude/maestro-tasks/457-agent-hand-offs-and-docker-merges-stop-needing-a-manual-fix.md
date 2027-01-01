# Agent hand-offs and Docker merges stop needing a manual fix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code, tests, published instruction and agent text (messages in source code included), this project's own agent and handoff files, rebuilt plugin libs and a plugin version bump (patch). It removes five causes of extra rounds or manual fixes found in the post-mortem of tasks 448 to 455. No approval, review, cold review or test step is removed or made optional.

(1) A wrong last line (448, 455). Two clear replies had no route. 'HANDOFF: HANDOFF: success' reads as the label 'HANDOFF: success': read a repeated prefix as one, for every label, wherever labels are read. 'HANDOFF: reviewer' from a step whose success edge leads to the reviewer: route it as success, recorded as a near miss, only when the report's verdict is SUCCESS, the whole label is exactly the name of the step's one success receiver, and no condition edge of the step leads to that receiver. In every other case the label stays unrouted, as today; a FAIL verdict or no verdict never becomes a success. Every reader of a logged label gives the same answer, including the missing-payload check on a resume, which today reads the label without the verdict; and the plan moves along the success edge, not a condition edge. The hand-back gate refuses both labels when its judgement is called directly, yet both replies got through; whether the gate ran, or the agent repeated the same wrong label (let through by design), is not known. The gate was never confirmed live in a Docker worker. Check that its registration, session lookup and judgement work with a Docker worker's hook setup (hooks registered from the main checkout by absolute path, session state of a task worktree), with a test that runs the real hook script on that layout, and fix it if it does not refuse there.

(2) The broken tests list after a cold review fix (453). A builder that fixes a cold review finding hands back to the cold reviewer, a route with no payload to the test agent, so tests broken by the fix were named only in its reply and copied by hand. On that route the builder also brings the brokenTests list and the test run of its hand-off to the test agent up to date, the orchestrator's separate broken-tests file is remade from that, and the test agent gets the newest list when its step comes. The cold reviewer still gets only that separate file, never the builder's account of the change. When the builder's test payload was not written in that run, the stop hook names the missing file as a hand-off issue, as it does for the builder's other payloads; it does not block the route. If the paths-only text of the cold review payload changes, change its source in step-names.ts and list the old text among the previous ones, so that existing projects are updated; never edit the generated overlay by hand.

(3) A refused check (452, 453). In Code Mode the confined agents may run a fixed list of check commands; the just recipes on it are test, lint, typecheck, check and verify. Add the just recipe affected-tests with no argument, or with its --list option or --base and one plain revision. Give it its own template, not an entry in the shared recipe list: nothing before the recipe name (no --justfile or --working-directory), no second recipe in the call, and a revision type of its own that refuses a range (a..b), a leading dash and shell characters. The name is a convention like test and verify: in another project it runs that project's own recipe, and the guard documentation says so. Nothing else is opened: not as a package script, a turbo task or any other recipe, and no other option. This is a guard change.

(4) Dependencies in a Docker worker (448, 451). A merge turn that brings in a changed lockfile leaves the container without the new packages, so the full run fails once. A Docker worker's merge turn gets one conditional step right after the merge (after the resolution commit when it conflicted), before the version step and any test run: when the merge changed the lockfile, install from it, frozen, into the container's own packages with the shared store that the launcher uses; skip it otherwise. The step prints the exact command for the project's package manager, from the same function the launcher's own install uses; with no known package manager there is no step. A host worker's turn is unchanged. In 448 a worker's own install also left a store folder in the worktree, which blocks the merge, although the container's environment names the shared store. The cause: the container sets npm_config_store_dir, which the pinned pnpm 12.10.1 ignores; it reads pnpm_config_store_dir (checked on the host with 'pnpm store path'). Set the new name beside the old one, which older pnpm versions read, in every container the launcher starts, and refuse pnpm_config_* in a project's image fragment as npm_config_* is refused; the worker secrets filter follows the launcher's own names, and a test shows it. The Docker worker text says in one sentence to add a dependency with the package manager and never to edit the lockfile by hand.

(5) Untested criteria (448, 451). The test agent answered SUCCESS with acceptance criteria that had no test, and with tests that passed without running the real code; the reviewer then sent the work back. In the published test agent and this project's copy: before SUCCESS, every acceptance criterion has a test or a stated reason why it cannot have one, given in the acceptance coverage list; the reason says what makes a test impossible here (for example a live host), and 'not done yet', 'out of time' or 'covered by the builder' is not one; one without either is work left to do, so do it. A new test must be shown to reach the code it is about; one that passes because its target is missing or not installed counts as no test. This asks for no extra full run.

## Acceptance criteria

- [ ] Tests show that a repeated HANDOFF prefix, before success and before a condition label, routes like the single one at the hand-back gate, at the stop judgement and in the next action
- [ ] Tests show that the bare name of the step's success receiver with a SUCCESS verdict routes as success at the gate, at the stop judgement, in the next action and plan, and in the missing-payload check of a resumed receiver, and is recorded as a near miss, and that it stays unrouted with a FAIL verdict, with no verdict, when a condition edge leads to the same agent, when it names another agent, and when the label holds any other word
- [ ] A test runs the real hand-back gate script with a Docker worker's hook registration and folder layout and shows that a label with no route is refused with the accepted labels; the report says whether a fix was needed; the report states that this does not prove Claude Code calls the hook in a container, and gives one exact live check to run in the first Docker worker started after the landing, which does not hold up this task
- [ ] After a fix of a cold review finding that breaks more tests, the test agent and the cold reviewer both receive the updated list from a file; the cold reviewer receives nothing else from the builder; a test covers the file delivery and the wording; a test shows that a builder that did not update the file is reported
- [ ] Guard tests show that a confined agent in Code Mode may run just affected-tests in the listed forms only, and that other recipes, other options, a justfile or folder option, a second recipe, a revision range, command chaining, redirections and the same name through another runner are still refused
- [ ] A Docker worker's merge turn holds the install step with an exact command, only for a changed lockfile, right after the merge and before any test run, for each package manager the launcher installs with; a host worker's turn is unchanged; tests cover both, and the manager's reference and the Docker worker text agree with it
- [ ] With both store variables set in the check command as the changed launcher sets them, the pinned pnpm resolves its store to the shared one with no option given, shown by a check on the real pnpm version; the report gives the output with and without the new variable; tests cover the environment the launcher sets in the install and agent containers and the refusal of pnpm_config_* in an image fragment; the Docker worker text says never to edit the lockfile by hand
- [ ] The published test agent, this project's copy, the published reviewer's coverage check and the test-to-reviewer payload state the same rule, including which reasons do not count; the wording tests cover it
- [ ] The full verification passes at the landing (parity needs one host refresh first)

## Touched surfaces

- apps/maestro/src/core: handoff-label.ts, handoff-route.ts, handoff-routes.ts, handoff-check.ts, handoff-payload.ts, handback-judge.ts, handback-gate.ts, next-action.ts, resume-delivery.ts, runtime-instructions.ts, step-names.ts (source of the generated cold review overlay)
- apps/maestro/src/core: repl-code.ts, merge-turn-gate.ts, worker-runtime.ts
- guarded, cold review: handback-judge.ts, next-action.ts, repl-code.ts, merge-turn-gate.ts, worker-runtime.ts, maestro-epic.cjs, maestro-handback-gate.js; handback-gate.ts is deliberately not on the guarded list, leave it off
- plugins/maestro/scripts: maestro-epic.cjs, maestro-inject-agent-context.js, maestro-handback-gate.js (only if the check finds a fault)
- plugins/maestro/agents/test.md and reviewer.md, .claude/agents/test.md, .claude/agents/reviewer--cold-review.md (generated from the reviewer agent)
- .claude/handoffs: backend and frontend test payloads, test/reviewer.md
- plugins/maestro/skills/maestro-manager/references: merging.md, containerized-worker.md, docker-workers.md; plugins/maestro/skills/maestro-install/references/herdr.md (reserved names)
- .claude/skills: maestro-architecture (hooks, hand-offs, worker-image), workers-and-landing, task-queue (Docker workers), guard-design, maestro-review-checklist (the list of commands a confined agent may run)
- generated: plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 456, whichever merges second sets the higher plugin version

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** Late hand-backs were fixed one reader at a time: the final review and then the test step (twice) each found another place that disagreed with on-time replies. The first full sweep checked several readers only by reading the code, and wrongly said the post-mortem agreed. Cost: three fix rounds, each with a cold review and a test step.
  **Fix:** none
- **Problem:** The orchestrator asked the builder to check the other paths printed in the merge-turn step for the same quoting fault. The builder then changed the host worker's turn, which the ticket says stays unchanged. Cost: one cold review FAIL and a revert.
  **Fix:** none
- **Problem:** The guard tests for `just affected-tests` chained it only with programs that are refused anyway, so they passed while chaining with allowed commands got through. The cold review found it.
  **Fix:** none
- **Problem:** `node <worktree>/scripts/guard-diff-check.mjs`, started from the main checkout, checked the main checkout and printed `skip`. Taken at its word, it would have skipped the cold review. It gives no sign of which checkout it looked at.
  **Fix:** none
- **Problem:** After a fix asked for by the final review, the action line went straight back to the reviewer and listed the cold review and test steps as skipped, although the fix changed a guarded file. The orchestrator ran both by hand.
  **Fix:** none
- **Problem:** The computer went to sleep twice during the run. Test runs then showed timeouts that looked like failures (25 in one run, 9 in another), and had to be repeated.
  **Fix:** none
