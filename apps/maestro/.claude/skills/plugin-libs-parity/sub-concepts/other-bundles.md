# `maestro-skill-availability` and the smaller bundles

"No guard" = a stale bundle throws a `TypeError`. "Silent" = it keeps the old behaviour with no error.

## `maestro-skill-availability`

A copied asset, so a rename also breaks project copies until a re-install. It requires `child_process`,
through `worktree-list.ts`.

- `skill-availability.ts`: seeds and the stale-reference check (`findStaleSkillRefs`, `readSkillSettings`,
  `readSkillSources`, `collectSkillRefs`, which counts `pr_skill`), and the disable decision
  (`skillDisabledReason`, `isSkillListed`, `readDisableRules`). `discoverSkills` imports that decision, so
  **an edit here changes the app's skill lists too**. `readJsonChecked` and `UnreadableFile` carry the
  `unconfirmed`/`unconfirmedNote` report fields.
- **Hidden user settings (`306`)**: inside the Bash sandbox a missing user `settings.json` is an
  `UnreadableFile` marked `hidden`, not absent. It leaves a plugin skill unconfirmed only when
  `installed_plugins.json` records that plugin at user scope (`SkillSources.userScopePlugins`);
  `unconfirmedNote` then names an outside-the-sandbox re-check (`StaleRefsOptions.recheckCommand`, used by
  `maestro-stale-refs.cjs`). A stale bundle calls the hidden file absent.
- `isSandboxed` reads `SANDBOX_RUNTIME=1` from the environment at hook time, not the project's
  `sandbox.enabled`. `maestro-task-status.cjs` (`sandboxedNow`), `maestro-sandbox-allow.cjs` and
  `maestro-worker-runtime.cjs` (`userSettingsHidden`) call it inside a try/catch. Silent: every caller reads
  "outside the sandbox".
- `user-settings-files.ts` (`312`): `userConfigDirs`, `userSettingsFiles`, the one list of user settings
  files. No guard in `maestro-sandbox-allow.cjs --user-settings` and `maestro-task-status.cjs
  user-settings`.
- `landing-pr.ts`: `planPrLanding` (the PR skill's availability, and the base from `defaultBranch`), behind
  `maestro-task-status.cjs pr-plan`. It imports `landing-guards.ts`, so the bundle moves with that file.
- `protected-plugin.ts` (`289`): the sandbox-excluded commands and the protected installed plugin copy they
  run from: `EXCLUDED_IDS`, `excludedCommands`, `protectedPluginCopy`, `protectedCommandFor`,
  `hardenExcludedRun`, `applyExcludedRun`, `workerWritableRoots`, and the pinned-git helpers
  (`pinGitSpawns`, `planGitSpawn`, `safeGitEnv`, `pinnedGitEnv`). `maestro-sandbox-allow.cjs` and every
  excluded script (`maestro-task-status`, `-epic`, `-agent-forks`, `-render-orchestrator`) load it from
  their own folder. `writableHolder` and `pinnedToolCheck` serve the pinned image build.
  `protectedCommandWithWhy` names the protected re-run on a refusal in `maestro-report-reconcile.cjs`, in a
  try/catch: a stale bundle only drops that command.
- `shell-names.ts` (`SHELL_NAMES`, `BUSYBOX`, `isShellProgram`) and `git-spawn-wrappers.ts`
  (`WRAPPER_NAMES`, `wrappedRuns`, `setterAt`; imported only by `protected-plugin.ts`): plain leaves
  (`407`, `408`). They ride every bundle that carries `protected-plugin.ts`, so grep for them and read
  every `lib/` diff.
- `hook-delivery.ts` (`290`: Maestro's hooks run only from files a sandboxed session cannot replace; rules
  in `installing-maestro` and `workers-and-landing`): `hookDelivery`, `undeliveredHooks`,
  `removeMaestroHooks`, `registersMaestroHooks`, `linkedWorktrees`, `oldFormWorktrees`.
  `maestro-install.js` has no guard, so a stale bundle fails the install.

## Smaller bundles

- **`maestro-seed`**: `seed.ts`, `maestroConfigRefusal` (`config-usable.ts`), and through `seed.ts` the
  label modules `manager-review-label.ts` and `scribe-test-label.ts` (the scribe → test edge) and
  `skill-lists.ts`. An edit to any of them moves this bundle.
- **`maestro-skill-lists`**: `resolveSkillLists`, behind both Step 1 and end-skills scripts, plus
  `prSkill`, `PR_LANDING_SKILL`, `BUILT_IN_LANDING_SKILLS`, `DEFAULT_PR_SKILL`.
- **`maestro-skill-regions`**: the managed-region helpers, and `syncOrchestratorDescription`,
  `frontmatterDescription`, `PRIOR_ORCHESTRATOR_DESCRIPTIONS` (`278`), called by both installers. An edit to
  the prior-description list is a `src/core` edit: rebuild and refresh the mirror. `updating-maestro`'s
  frontmatter trap says when a template description needs an entry there.
- **`maestro-stop-instructions`**: `stop-instructions.ts` (`renderStop`, `stopCommand`, `STOP_NAMES`,
  `stopShownAt`, `markStopShown`) and `runtime-instructions.ts` (`RUNTIME_PARTS`, `isRuntimePart`,
  `renderRuntime`, `runtimeCommand`; imports nothing). It carries part of `epics.ts`.
- **`maestro-generated-agents`**: `planGeneratedAgents`, `syncGeneratedAgents`, `agentStepDenial`, with
  `step-names.ts`, which `config-validate.ts` imports, so `maestro-session` moves too.
- **`maestro-report-reconcile`**: `listReportReconciles`, `applyReportReconcile`, `applyReportReconciles`,
  `summarizeReportReconcile`, `reportReconcileDetail`, `readProjectTextFile`, `readReconcileManifest`
  (`list`, `show <agent>`, `apply`, `apply --manifest`), driven by `/maestro-update`. It reaches
  `report-defaults.ts`, so it requires `node:sqlite`: the CLI guards the `require` and prints
  `cannot load lib/maestro-report-reconcile.cjs (…)`. The calls have no guard, so a stale lib fails `list`,
  `show` and both `apply` forms.
- **`maestro-agent-sync`**: `computeAgentSync`, for `maestro-agent-forks.cjs` (the CLI `/maestro-update`
  drives) and `maestro-step0.js`, which requires the function directly instead of spawning the CLI.
- **`maestro-workflow-spec`**: only the standalone CLI requires it, with no degrade path, so a failed
  `require` fails the CLI. It pulls in no `node:sqlite`, but that is incidental, not an invariant.
- **`maestro-team-meeting`**: `team-meeting.ts`'s pure logic (briefs, proposal schema, conflicts, tally).
  Plugin-only. The meeting flag the hooks read is in `maestro-session` instead.
- **`maestro-agent-fork`, `maestro-rule-move`**: plugin-only, each required by one script
  (`maestro-agent-fork.cjs`, `maestro-rules.cjs`). `maestro-agent-forks.cjs` is the copied script, which is
  why `fork` is not a subcommand of it. `maestro-rule-move` reads `config.ts`, so a new `mergeSlice` arm
  moves it.
