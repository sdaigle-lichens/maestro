# The 19 unhandled skill-gap reports, copied 2026-12-29

Copies of git-ignored handoff files, oldest task first. They describe the code as it was when each was written.

## task-290/scribe/backend.2.md

<!-- maestro:run_id=0564da7e-020c-402d-9c02-03319e79bdd1 -->
```json
{
  "skill_gaps": [
    { "skill": "installing-maestro", "missing": "290 delivery rule: a protected, enabled, project-applicable plugin delivering every hook means install/update register no Maestro hook and remove old ones (hook-delivery.ts, hooksProtected/hooksWhy/hooksMigrated/oldFormWorktrees); 'Why the install is project-local' is now conditional" },
    { "skill": "installing-maestro", "missing": "hook-arbitration sub-concept is outdated: projectOwnsHook now reads only CLAUDE_PROJECT_DIR's settings (and its checkout root), needs the twin file, uses scriptNameIn, and stands down in Docker with MAESTRO_WORKER_HOOKS=project; samePath removed" },
    { "skill": "updating-maestro", "missing": "protected projects get hook changes only through a plugin version bump plus /reload-plugins (also in this repo); session-start pluginBehindWarning from the plugin heartbeat" },
    { "skill": "workers-and-landing", "missing": "container runs Maestro hooks from absolute read-only <repoRoot>/.claude/scripts via --settings, MAESTRO_WORKER_HOOKS=project, settings.json mounted as a copy without Maestro hooks (containerSettingsCopy)" }
  ]
}
```

## task-290/scribe/reviewer.2.md

<!-- maestro:run_id=0564da7e-020c-402d-9c02-03319e79bdd1 -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/src/core/hook-delivery.ts (hookDelivery, undeliveredHooks, removeMaestroHooks, registersMaestroHooks, linkedWorktrees, oldFormWorktrees; bundled into maestro-skill-availability.cjs)",
    "added apps/maestro/test/core/hook-delivery-290.test.ts"
  ],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": [
    "Hook delivery (290, option A): when the maestro plugin is installed for the project, enabled, protected (protectedPluginCopy) and its hooks.json delivers every HOOK_REGISTRATIONS entry, install/update register NO Maestro hook in settings.json or settings.local.json and remove any found (hooksMigrated). Otherwise the .claude/scripts form stays and hooksWhy says why. All or nothing. -> installing-maestro, updating-maestro, maestro-architecture (hooks.md)",
    "Stand-down rule changed: projectOwnsHook/pluginCopyStandsDown read only the session's own CLAUDE_PROJECT_DIR settings (never the payload cwd's), require the twin file to exist where the registered command runs it, and never stand down without an absolute CLAUDE_PROJECT_DIR; recordDir no longer counts. -> maestro-architecture hooks.md, guard-design (consider a bypass row: a foreign repo's settings in cwd switching a plugin hook off)",
    "Docker worker: launcher sets MAESTRO_WORKER_HOOKS=project (with MAESTRO_WORKER_RUNTIME=docker) and registers every Maestro hook by absolute quoted path from the main checkout's read-only .claude/scripts in the --settings override; containerSettingsCopy strips the rev-parse registrations from the mounted settings.json; the image's writable plugin copies stand down. -> workers-and-landing",
    "SessionStart plugin-behind warning: the plugin .js copy of maestro-session-heartbeat prints one systemMessage when plugin.json version < maestro.json runtimeVersion (pluginBehindWarning); never from a .cjs copy, never blocks. -> updating-maestro",
    "Cost to document (manager q046): a hook change in this repo reaches its own sessions only after a plugin version bump and plugin update, not via pnpm refresh:runtime. -> updating-maestro, maestro-architecture"
  ],
  "schema_changes": [
    "InstallReport: hooksProtected, hooksWhy, hooksMigrated, oldFormWorktrees (optional); InstallStatus: hooksProtected, hooksWhy (optional); maestro-install.js summary adds hooksProtected, hooksDelivery, hooksWhy, hooksMigrated, oldFormWorktrees"
  ],
  "workflow_or_process_changes": [
    "Docs still owed by @scribe (ticket acceptance): list what remains unprotected (a writable settings file, the project's own non-Maestro hooks, the herdr opt-in); the done-report limits from Manager direction (edit without version bump undetected, running sessions/workers keep old hooks until reload/restart, Docker image keeps build-time plugin version, a plugin older than the check cannot warn); that a clone without the plugin has no Maestro hooks from the tracked settings.json until it runs the install",
    "Host checks still owed in the done report: acceptance item 1 (real-sandbox planted-script probe) and item 5 (hooks fire in a Docker worker container)"
  ],
  "skill_gaps": [
    { "skill": "guard-design", "missing": "No row or section for hook delivery (290): hooks run outside the sandbox, so a hook registration must name a file no sandboxed session can replace; the stand-down must never read a foreign cwd's settings" },
    { "skill": "installing-maestro", "missing": "The plugin-vs-project hook form decision (hookDelivery's five conditions) and the migration from both settings files" }
  ]
}
```

## task-316/scribe/refactor.2.md

<!-- maestro:run_id=e00dcf85-b527-4e0d-b4f0-5382a7328658 -->
```json
{
  "new_code_patterns_or_rules": [
    "guard-design SKILL.md, new bypass row (316): 'A script word expanded by the shell (glob, brace, extglob, zsh **), or a program reached through a wrapper whose option grammar the guard does not model (flock, ionice, chrt, taskset, doas, firejail...), read literally or skipped.' Rule that closed it: fail closed by allowlist, not by model. A script word that is not a plain word (secret-guard PLAIN_WORD style) is unread unless its literal file is refused first; a missing script operand is unread; past a non-reader program, every later word naming a shell, interpreter, recorder or the epic CLI is judged as a program start and every word with whitespace as shell text. Where: approval-guard.ts judgeShellRun / programAt scan (316).",
    "guard-design SKILL.md, generalise the 286 lesson to the shell: 'Never model a shell feature to find what it runs (expansion, a wrapper's options, which commands create files). Enumerating spellings or wrappers is a default-allow list and each review round finds the next entry. Refuse every spelling outside a small allowlist of plain forms.' Name the three rejected models of task 316 (brace/glob expansion engine, per-wrapper value-option table, CREATORS list) under a 'Rejected approaches (do not retry)' line.",
    "guard-design SKILL.md Accepted limits: add the false refusals the fail-closed design accepts: `bash scripts/*.sh`, `node {a,b}.js`, a quoted literal glob file name, a script created earlier on the same line; the refusal message says to name the file. Keep 'a file executed directly' and '$ paths fail open' as they are.",
    "@test / @reviewer agent notes: when the same defectClass repeats across rounds of a guard task, route to refactor for a fail-closed redesign rather than another enumeration round (task 316 needed three rounds before this)."
  ],
  "skill_gaps": [
    { "skill": "guard-design", "missing": "Rule 1 says fail closed but gives no shell-specific guidance; nothing said that modelling expansion or wrapper option grammar is itself a fail-open design, so @backend modelled them for three rounds." },
    { "skill": "guard-design", "missing": "The 'Extend shellStdin, never a second stdin reader' rule was broken (shellInput) without being caught; the testing section should list it as a review check." }
  ]
}
```

## task-316/scribe/reviewer.2.md

<!-- maestro:run_id=e00dcf85-b527-4e0d-b4f0-5382a7328658 -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/test/core/approval-guard-316.test.ts",
    "added apps/maestro/test/core/approval-guard-316-expansion.test.ts",
    "added apps/maestro/test/core/approval-guard-316-file-reach.test.ts",
    "added apps/maestro/test/core/approval-guard-316-hook.test.ts",
    "added apps/maestro/test/core/approval-guard-316-new-rules.test.ts",
    "added apps/maestro/test/core/approval-guard-316-round3.test.ts",
    "added apps/maestro/test/core/approval-guard-316-round4.test.ts",
    "added apps/maestro/test/core/approval-guard-316-verify.test.ts",
    "added apps/maestro/test/core/maestro-validate-tasks-316.test.ts"
  ],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": [
    "guard-design skill: the approval guard judges a shell by the script it actually runs however it is handed over (-c text, script file after an option bundle, stdin sources, process substitution, eval, program-text argument lists); a script it cannot read fails closed with a refusal that names a workaround (FIX table in approval-guard.ts).",
    "guard-design skill, Accepted limits row 'A command built from pieces at run time': refine it. A shell text built at run time (Unread kind `built`: a -c/eval/here-string word holding a variable or command substitution, what a pipeline writes into a shell, a non-literal argv list) is refused only on the call's own line; inside a script file read from disk it is allowed (everyday idioms: eval \"$(ssh-agent -s)\", sh -c \"pnpm $c\"), because 'run it as a file' would loop back. The literal parts of such a text are still judged in a file: a protected command or the recorder spelled literally is still refused. A decoded $'...' word stays refused everywhere (kind `other`).",
    "guard-design skill: a refusal for text inside a script file names the holder file, and the outer file run from the line when they differ (`readingFiles` stack in approval-guard.ts).",
    "guard-design skill: glob/brace expansion of script and program words is done by the real shells, /bin/bash --norc --noprofile and /bin/zsh -f (PATH lookup only where /bin has none), minimal env, 2 s timeout, 64-word cap; patterns holding $, backtick or ( are refused before any shell sees them.",
    "known limit to document (guard-design): a script file fed on a shell's input (bash < a.sh, cat a.sh | bash) is judged as line input, so a built text in it is still refused; the workaround bash <file> works.",
    "known limit to document (guard-design or hooks.md): running a shipped script through node from Bash is refused when its text names a manager-only subcommand (the approval-guard hook file itself mentions approve); this is the file-level rule working as specified.",
    "task-queue skill: maestro-validate-tasks writes its tracker through the shared writeAtomic (exported from maestro-session.cjs), no private temp-and-rename."
  ],
  "schema_changes": ["none"],
  "workflow_or_process_changes": ["none"],
  "skill_gaps": [
    { "skill": "guard-design", "missing": "Nothing on how shell texts built at run time are judged differently on the line and inside a script file, nor the Unread kinds (missing, input, built, other) and the reach levels (LINE, FILE, SECONDARY) that decide when an unread script refuses." }
  ]
}
```

## task-316/scribe/test.2.md

<!-- maestro:run_id=e00dcf85-b527-4e0d-b4f0-5382a7328658 -->
```json
{
  "skill_gaps": [
    {
      "skill": "guard-design",
      "missing": "How a test calls the in-process approval guard. The 'Testing a guard change' section names the real-hook spawn and one test per bypass row, but not the in-process entry point: approvalGuardHit(tool, input, cwd, dirs) from apps/maestro/src/core/approval-guard.ts, returning null (allowed) or a refusal kind string, the ApprovalGuardDirs shape (home, approvals, keys) a test must pass, and that test files build protected strings from pieces. I had to take this from the existing 316 test files."
    }
  ]
}
```

## task-325/scribe/backend.2.md

<!-- maestro:run_id=e86e5d24-f165-49d1-9003-c4a84a3262dc -->
```json
{
  "skill_gaps": [
    {
      "skill": "guard-design",
      "missing": "The 'Open, not fixed (322)' paragraph is now closed by 325: shellExpand runs a third expander (bash with `shopt -s globstar || exit 3`) for any call whose patterns hold a whole-component ** with no / after it (TRAILING_GLOBSTAR); a bash without globstar (macOS 3.2) or no bash makes the word unread. Needs a bypass-table row 35 and the paragraph removed or rewritten."
    },
    {
      "skill": "guard-design",
      "missing": "Text fed into a shell (`cat f | bash`) that is refused as 'command' sets no lastScriptRefusal, so the refusal does not name the file; the skill's 'Refusals name the file' rule does not say this path is an exception."
    }
  ]
}
```

## task-325/scribe/reviewer.2.md

<!-- maestro:run_id=e86e5d24-f165-49d1-9003-c4a84a3262dc -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/test/core/approval-guard-325-trailing-globstar.test.ts"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "guard-design: close the 'Open, not fixed (322)' note and add a bypass row: a whole-component ** with no / after it (dir/**, **, {a,b}/**, and words whose braces make one, e.g. d/{*,}*) is always also expanded by bash with globstar on (GLOBSTAR_EXPANDER); braces are expanded by the real bash with set -f (BRACE_EXPANDER, globstarReach), never by the guard; where that brace run fails, any {+* pattern counts. Where: shellExpand, globstarReach (325)",
    "guard-design: exit codes: EXPAND_SCRIPT exits 3 on an eval failure (generic 'could not expand'); GLOBSTAR_EXPANDER exits 4 when shopt -s globstar fails (macOS bash 3.2), and that word is unread",
    "guard-design accepted limits: on macOS bash 3.2 a trailing-** word is refused as unread even when clean; with no bash installed any pattern holding { and * is unread (fail closed)",
    "guard-design open finding (for the epic): 322's RECURSIVE regex has the same brace gap (bash {*,}*/run.sh with no zsh is not refused as recursive)"
  ],
  "schema_changes": [
    "none"
  ],
  "workflow_or_process_changes": [
    "none"
  ],
  "skill_gaps": [
    {
      "skill": "guard-design",
      "missing": "did not say that brace expansion runs before globbing, so a check on a word as written misses forms the braces make (round-1 bypass d/{*,}*)"
    }
  ]
}
```

## task-329/scribe/reviewer.2.md

<!-- maestro:run_id=df8c020e-7d6e-49a4-904d-f9c5e38294a6 -->
```json
{
  "files_added_removed_renamed": ["added apps/maestro/test/core/worker-prepare-329.test.ts", "added apps/maestro/test/core/worker-worktree-329.test.ts", "added apps/maestro/test/core/worker-launch-refusal-329.test.ts"],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": [
    "worktree-footprint.ts confirmEntryFd: on Linux a file opened no-follow through a pinned folder fd is confirmed by re-checking the folder (confirmFd on the pinned dir) plus dev+ino of the entry lstat'ed through /proc/self/fd/<dir>/<name>, NOT by readlink of the file's own /proc/self/fd (Docker Desktop virtiofs names newly created files by /run/host_virtiofs/... backing path). Receiver: workers-and-landing skill (worktree prepare) and guard-design (no-follow write rules).",
    "Launcher runPrepare (plugins/maestro/scripts/maestro-worker-runtime.cjs): prepare output is piped, echoed, and a 'Maestro tasks: worker worktree for <task> is NOT ready: <why>' line stops the launch before install/container (prepareNotReadyReason / prepareRefusalMessage in worker-runtime.ts). Receiver: workers-and-landing skill.",
    "test/helpers/env.ts pinnedEnv now deletes an inherited MAESTRO_APPROVALS_DIR unless passed in extra (it broke guard-once-321 inside Docker workers). Receiver: test-maestro-desktop skill's 'pin or delete per spawn' list."
  ],
  "schema_changes": ["none"],
  "workflow_or_process_changes": ["none; user still runs ! pnpm refresh:runtime for the 3 stale .claude/scripts mirrors"],
  "skill_gaps": [
    { "skill": "test-maestro-desktop", "missing": "MAESTRO_APPROVALS_DIR is not in the list of env variables a spawned hook test must pin or delete (only HOME, CLAUDE_CODE_SESSION_ID, GUARDRAILS_PNPM_STORE)" },
    { "skill": "workers-and-landing", "missing": "that /proc/self/fd readlink is unreliable for newly created files on Docker Desktop virtiofs bind mounts, and that the launcher now refuses on a NOT ready prepare line" }
  ]
}
```

## task-330/scribe/reviewer.2.md

<!-- maestro:run_id=88940f56-663e-4847-9034-a87f5d6f158a -->
```json
{
  "files_added_removed_renamed": ["added apps/maestro/test/core/finish-worker-exempt-330.test.ts"],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": [
    "finish-worker is a new sandbox exclusion id (protected-plugin.ts EXCLUDED_IDS/ENTRY_SHAPE/OURS_ABSOLUTE/ENTRY_WHY); its pinned form (exemptFinish in plugins/maestro/scripts/maestro-epic.cjs) runs git only: worktree remove (no --force) and branch -d, after exemptFinishCheck (worker-delivery.ts) and a merge-base --is-ancestor check; no teardown, no compose, no epic-state write -> workers-and-landing + guard-design",
    "PINNED_COMMANDS_MIN_VERSION raised to 0.16.106 (manager-accepted); plugin 0.16.105 -> 0.16.106. The user must update the plugin and run /maestro-update after the merge -> workers-and-landing / updating-maestro",
    "merge-plan prints a Docker worker's merge step as docker-merge (PlanInput.dockerMerge; separate when exempt, else part of the user's ! line); merge of a Docker task inside the sandbox refuses and names docker-merge -> workers-and-landing, task-queue landing sub-concept",
    "HERDR_PANE_ID widened to w<alnum>:p<alnum> (wR:p3F) -> workers-and-landing 'Things that bite' line saying close gate requires w<n>:p<n>"
  ],
  "schema_changes": ["none"],
  "workflow_or_process_changes": [
    "the epic manager lands a Docker worker with docker-merge and cleans up with the pinned finish-worker itself; maestro-manager SKILL.md update is the scribe's step",
    "host user must run ! pnpm refresh:runtime (parity.test.ts mirror failures only)"
  ],
  "skill_gaps": [
    { "skill": "workers-and-landing", "missing": "still says the close gate requires w<n>:p<n>; no mention of finish-worker exclusion or docker-merge as the merge-plan step" }
  ]
}
```

## task-334/scribe/reviewer.2.md

<!-- maestro:run_id=60912234-4c72-4b35-ab0f-780398e84822 -->
```json
{
  "files_added_removed_renamed": ["added plugins/maestro/skills/maestro-install/references/installer-writes.md (what maestro-install.js writes and every JSON summary field; linked from install step 6 and update step 2; tightened to 5637 bytes in round 4)"],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": ["none"],
  "schema_changes": ["none"],
  "workflow_or_process_changes": ["none"],
  "skill_gaps": [
    { "skill": "installing-maestro", "missing": "does not point to plugins/maestro/skills/maestro-install/references/installer-writes.md as the user-facing list of installer writes and summary fields. The uninstall skill's developer notes (uninstallRuntime(), HOOK_SCRIPT_NAMES derived from the install manifest, 060) were dropped from the plugin, and the report says they live in installing-maestro: check that they are there" }
  ]
}
```

## task-350/scribe/frontend.2.md

<!-- maestro:run_id=90a3f048-6688-4fca-8545-5077e5ae82db -->
```json
{
  "skill_gaps": [
    {
      "skill": "agents-view",
      "missing": "sub-concepts/forking-a-global-agent.md says forkAgent throws on any project agent and that the card hides the fork for every project-tier agent; since 350 a project agent with a fork record forks under a new name (agent-card.tsx forkRecorded, new-name field), and the shared rule lives in src/renderer/src/utils/forkable-agents.ts."
    },
    {
      "skill": "workflow-view",
      "missing": "sub-concepts/canvas-interactions.md says forkableAgents is the discovered agents whose source is not project; since 350 workflows.tsx also adds project agents named in agents.sync().entries (forkable-agents.ts)."
    }
  ]
}
```

## task-363/scribe/reviewer.2.md

<!-- maestro:run_id=d928fd70-cba1-48c8-9910-edbcb84a1d68 -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/src/core/managers-live-updates.ts (managersLiveUpdates driver, refreshPanes, managerKeysForPanes)",
    "added apps/maestro/test/core/managers-live-updates-363.test.ts, managers-live-updates-363-gaps.test.ts, herdr-events-363.test.ts, herdr-events-363-gaps.test.ts"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "managers-rail SKILL.md: the 5 s poll is gone. MANAGERS_POLL_MS = MANAGERS_FALLBACK_POLL_MS = 15 s backstop in both modes; herdr pane.agent_status_changed events over herdr's unix socket (path from the socket: line of `herdr status server`, NDJSON, events.subscribe -> subscription_started) refresh a manager after one fixed 250 ms window from the first event (not extended); reconnect backoff 1,2,4..30 s reset on live; going live refreshes every watched pane once with no reconnect; a changed pane set opens a new connection",
    "managers-rail SKILL.md: herdr-client.ts gains HerdrEventSource, herdrEventsOver, nodeHerdrEvents (node:net), parseHerdrEvent (dots or underscores, explicit pane ids only, never throws), parseSocketPath, HERDR_EVENTS_BUILT_AGAINST = '0.9.5 / protocol 22'; new IPC event managers:activity (keys) sent after every event-driven refresh even when the snapshot is unchanged (fast turn); manager.$key.tsx reloads its page when its key is listed",
    "managers-rail SKILL.md (round 3): refreshPanes waits until no refresh is in flight (deps.inFlight), then drops the event panes' cached transcripts and starts refreshManagers in the same synchronous step, so a refresh begun before the event cannot put an older transcript read back; contract: refresh must start synchronously (pass refreshManagers, never an async wrapper with an await before it). Known, pre-363: reply and menu presses still drop the cache then call refreshManagers without waiting; a later herdr event corrects them",
    "managers-rail SKILL.md Files table and Tests section: add core/managers-live-updates.ts and the four 363 test files",
    "electron-shell-invariants SKILL.md: the managers rail counter-instance now names a main-owned event driver plus 15 s backstop, not a herdr poller"
  ],
  "schema_changes": [
    "none (no ManagersSnapshot change; new IPC_EVENTS.managersActivity and MaestroApi.managers.onActivity)"
  ],
  "workflow_or_process_changes": [
    "none"
  ],
  "skill_gaps": [
    {
      "skill": "managers-rail",
      "missing": "still says MANAGERS_POLL_MS = 5000 and 'one app-wide poll'; has no section on the event subscription, managers:activity, the backoff or the refreshPanes in-flight wait"
    }
  ]
}
```

## task-363/scribe/reviewer.3.md

<!-- maestro:run_id=d928fd70-cba1-48c8-9910-edbcb84a1d68 -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/src/core/herdr-events.ts (round 4: every 363 event addition moved out of herdr-client.ts, which is back to its cc747af7 text because plugins/maestro/scripts/lib/maestro-epic.cjs bundles it)"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "managers-rail SKILL.md line 24 (Files table): core/herdr-client.ts no longer holds the event subscription; add a row for core/herdr-events.ts: HERDR_EVENTS_BUILT_AGAINST, HerdrEventSource, herdrEventsOver, nodeHerdrEvents (node:net), parseHerdrEvent, parseSocketPath, its own `herdr status server` exec",
    "managers-rail SKILL.md line 44 heading 'herdr-client.ts: the only herdr caller for this epic' and lines 59-61, 220: move the event subscription, event parse and version record bullets under a herdr-events.ts heading. Rule: herdr-events.ts is app-only and must never be imported from the plugin-entries graph, because herdr-client.ts is bundled into maestro-epic.cjs and any change to it needs a plugin version bump. herdr-events.ts imports isHerdrPaneId from herdr-client.ts (one way only) and keeps its own copy of herdrNames and the resolveOnPath/claudeChildPath exec: a change to how herdr is found must be made in both",
    "managers-rail SKILL.md 'Things that bite': 'Do not call herdr from anywhere else in the app' now has the herdr-events.ts exception (`herdr status server` plus the socket)",
    "claude-session-bridge SKILL.md line 129: add herdr-events.ts (363: `herdr status server` for the event socket's path) to the modules that import child_process, as test/isolation.test.ts now lists it"
  ],
  "schema_changes": [
    "none"
  ],
  "workflow_or_process_changes": [
    "none"
  ],
  "skill_gaps": [
    {
      "skill": "managers-rail",
      "missing": "says herdr-client.ts holds the event subscription and is the only herdr caller; did not warn that herdr-client.ts is bundled into the plugin's maestro-epic.cjs, so adding to it changes a plugin bundle (what made the round-3 full suite red)"
    },
    {
      "skill": "plugin-libs-parity",
      "missing": "no list of the app src/core modules a plugin lib bundles (herdr-client.ts is one), so a task scoped 'app-only' cannot tell in advance that it touches a bundled file"
    }
  ]
}
```

## task-369/scribe/reviewer.2.md

<!-- maestro:run_id=aabe0129-4d9b-4e57-b787-b9ac98eb863d -->
```json
{
  "files_added_removed_renamed": ["none"],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": ["maestro-sandbox-allow.cjs gains a third opt-in, --claude-launcher (with --decline-claude-launcher / --ask-claude-launcher, record .claude/maestro-sandbox/claude-launcher-decline.json, dry-run claudeLauncher { launcher, hidden, underHome, target, targetReadable, present, ask, ... }); concept skills that list the sandbox opt-ins (installing-maestro, workers-and-landing where it documents ready's image line) should name it"],
  "schema_changes": ["none"],
  "workflow_or_process_changes": ["maestro-update offers the claude launcher entry only when maestro.json has worker_runtime docker and claudeLauncher.ask is true; host check of ready <slug> after --apply --claude-launcher still pending before landing (manager asked: if the image line still says did not answer, add the target's versions parent folder to the same opt-in)"],
  "skill_gaps": [{ "skill": "maestro-review-checklist", "missing": "does not say which read-only commands a confined reviewer may run: just lint-file and grep are refused in Code Mode, so lint has to be cited from another agent's run" }]
}
```

## task-373/scribe/reviewer.2.md

<!-- maestro:run_id=bfec5307-6bc5-47cb-b290-768c5b21438e -->
```json
{
  "files_added_removed_renamed": [
    "added apps/maestro/src/core/stop-instructions.ts (renderStop, stopCommand, STOP_NAMES, stopShownAt/markStopShown)",
    "added apps/maestro/src/core/plugin-entries/maestro-stop-instructions.ts -> plugins/maestro/scripts/lib/maestro-stop-instructions.cjs (new install asset .claude/scripts/lib/maestro-stop-instructions.cjs)",
    "added apps/maestro/test/core/stop-instructions-373.test.ts, stop-cli-373.test.ts, test/helpers/stop-text.ts"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "Orchestrator stop bodies (manager-review, human-review, approval, handoff-issues, blocked, question) live in stop-instructions.ts and print via `node .claude/scripts/maestro-task-status.cjs stop <name> [--full]`; the template's STEPS keeps only each trigger, first command and hard rules. A wording change to a stop body edits stop-instructions.ts, not the template; wording tests read the stop output (test/helpers/stop-text.ts). Owner docs: maestro-architecture (orchestrator/Step 3) and plugin-libs-parity (new lib).",
    "The full body prints once per run: SessionPlan.stops_shown, tied to the active task by SessionPlan.stops_task. A new --task (same workflow) prints in full again; a same-task re-set or a `plan` re-record (rerecordPlan keeps both) prints a reminder; no plan means always full, nothing recorded.",
    "Mode-dependent text comes from the worker's RECORDED launch settings (recordedWorker), never the live maestro.json; unrecorded settings print every variant, labelled.",
    "approval-check NOT APPROVED, approval-request FALLBACK and 'saved' output, and the STOP:/ASK: next-action lines end with or name the stop command. Names are stable: tasks 374/375 build on them."
  ],
  "schema_changes": [
    "SessionPlan (session.json plan): stops_shown?: Record<string,string>, stops_task?: string|null"
  ],
  "workflow_or_process_changes": [
    "Orchestrator Step 3: at each stop, run `maestro-task-status.cjs stop <name>` first; `--full` after a context compaction"
  ],
  "skill_gaps": [
    {
      "skill": "workers-and-landing",
      "missing": "Base behaviour (348), not this task's: set-session-workflow keeps the plan's step progress across a new --task with the same workflow; only stops_shown is now tied to the task"
    }
  ]
}
```

## task-378/scribe/reviewer.2.md

<!-- maestro:run_id=d8e2f377-150d-445e-a567-962ea604e6bf -->
```json
{
  "files_added_removed_renamed": [
    "none (untracked .scratch-378/ and the .review.md brief stay out of the commit)"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "maestro-manager loads once per session: events are handled with the skill text already in context; reload only in a new session or after a compaction that kept a summary mention or a cut-short copy (truncated text counts as not in context). Lives in plugins/maestro/skills/maestro-manager/SKILL.md opening + description and the epic channel MCP instructions (maestro-epic-channel.cjs). Concept skills that quote the channel instructions (maestro-architecture / task-queue epics, if any) should use the new wording."
  ],
  "schema_changes": [
    "none"
  ],
  "workflow_or_process_changes": [
    "Criterion 2 (one load per session + at most one per compaction) is a post-landing user-run check: the done report must name it with the exact rerun command `! python3 /Users/samueldaigle/Documents/gits/maestro-task-378/.scratch-378/manager-loads.py` against sessions run on the new version (manager m035). plugin.json is 0.16.138 now; re-bump above main (0.16.139) at the merge turn."
  ],
  "skill_gaps": [
    {
      "skill": "maestro-review-checklist",
      "missing": "In Code Mode the reviewer cannot run `just lint-file <file>` (refused as not read-only) nor `git show <rev>:<path>`; only whole-repo `just lint`/`just check` pass the guard. Worth noting so reviewers don't burn calls."
    }
  ]
}
```

## task-398/scribe/backend.2.md

<!-- maestro:run_id=a800eeb2-1281-4404-b2b3-546fa0506b06 -->
```json
{
  "skill_gaps": [
    {
      "skill": "workers-and-landing",
      "gap": "Worker files table has no row for worker-coverage.ts (398): workerTaskFromBranch / workerCoverage, the pre-claim task lookup from MAESTRO_WORKER_BRANCH shared by maestro-step1-gates.cjs and maestro-worker-question-gate.js; worker-question-gate.ts row should mention step1ManagerQuestionNote."
    },
    {
      "skill": "maestro-architecture",
      "gap": "Step 1 description does not say a covered Docker worker's Step 1 line adds the manager-question rule (398), nor that the worker-question hook now acts before the claim."
    },
    {
      "skill": "plugin-libs-parity",
      "gap": "maestro-epic.cjs now bundles gate-project.ts (gateProjectConfig) via worker-coverage.ts; worth noting if bundle contents are listed."
    }
  ]
}
```

## task-413/scribe/reviewer.2.md

<!-- maestro:run_id=90cfc12d-0cd8-4564-8a08-fb5c1c3fe792 -->
```json
{
  "files_added_removed_renamed": ["none"],
  "justfile_commands_changed": ["none"],
  "new_code_patterns_or_rules": [
    "413: the channel server (plugins/maestro/scripts/maestro-epic-channel.cjs, testWanted + recordedBlock) decides whether watch_epic sends a delivery test. No test for flag ON + no recorded channel-blocked block + first call for the scope in this server run; one test for ON + block, UNKNOWN, or a repeated call; none for OFF. The manager follows the result. Already written into .claude/skills/maestro-architecture/sub-concepts/epics-and-workers.md and .claude/skills/task-queue/sub-concepts/docker-workers.md; check that no other developer skill (for example workers-and-landing or its sub-concepts) still states the 247 rule 'test on every call / flag never proof'.",
    "MAESTRO_CHANNEL_FLAG now also accepts 'unknown' (test override)."
  ],
  "schema_changes": ["none"],
  "workflow_or_process_changes": [
    "Manager skill: watch_epic's result is the authority. The core event table's Never column changed from 'take Channel flag: ON as proof' to 'go against watch_epic's result'. Accepted risk (user decision 2026-12-27): an unrecorded org block drops events silently, and a Docker worker's report waits until the user next writes to the manager.",
    "Host must run pnpm refresh:runtime at landing: .claude/scripts/lib/maestro-epic.cjs mirror is stale (the parity test's only 2 failures)."
  ],
  "skill_gaps": [
    { "skill": "maestro-review-checklist", "missing": "A confined reviewer's REPL guard also refuses plain grep, 'cd X && cmd', regex literals, var and globalThis in snippets; the checklist names only git diff with a pathspec, diff and just lint-file. Use git grep and string methods." }
  ]
}
```

## task-428/scribe/reviewer.2.md

<!-- maestro:run_id=8bbf5ffb-2e24-43cf-ab1d-0e440d564225 -->
```json
{
  "files_added_removed_renamed": [
    "apps/maestro/test/core/report-once-428.test.ts (added)"
  ],
  "justfile_commands_changed": [
    "none"
  ],
  "new_code_patterns_or_rules": [
    "more: is no standing reply field; formats add `more: <receiver>/<file>` only when a decision-changing fact is missing (already in .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md)",
    "Docker runtime report: one done report after the landing skill's commit (already in task-queue/sub-concepts/landing.md and next-action.md)"
  ],
  "schema_changes": [
    "none"
  ],
  "workflow_or_process_changes": [
    "Template Step 6 no longer says 'then complete the mark-task-done task'; the rule stays in template lines 52/90 and runtime report text (host REPORT_RUN, Docker DOCKER_REPORT_ONCE)",
    "PRIOR_SEEDS now keep the 425 body and the one before it per agent; pre-340/pre-144 priors dropped"
  ],
  "open_items": [
    "Developer docs on landing and replies (acceptance 'docs updated'): owner @scribe",
    "parity.test.ts 2 failures on 3 stale .claude/scripts/lib mirrors until host runs `! pnpm refresh:runtime`",
    "424/426 comparison belongs in the done report (orchestrator)"
  ],
  "skill_gaps": [
    {
      "skill": "maestro-review-checklist",
      "missing": "Confined reviewer Bash also refuses `cd <dir> && just ...` and `git grep` with a pathspec; works: `just --justfile <dir>/justfile --working-directory <dir> <recipe>` and `pnpm --dir <dir> exec vitest run ...`"
    }
  ]
}
```
