# Skill-gap outcomes, 2026-12-29 (task 444)

## SKILL.md sizes (bytes, before → after)

| File | Before | After | Change |
| --- | --- | --- | --- |
| maestro-review-checklist/SKILL.md | 3892 | 4183 | +291 (limit +300) |
| workers-and-landing/SKILL.md | 18567 | 18648 | +81 |
| guard-design/SKILL.md | 18879 | 18879 | none (sub-concept edit only) |
| installing-maestro, maestro-architecture, updating-maestro, managers-rail, plugin-libs-parity, test-maestro, agents-view, workflow-view SKILL.md | see before | unchanged | none |

Sub-concept edits: maestro-review-checklist/sub-concepts/confined-commands.md (new, 2721 bytes); guard-design/sub-concepts/pinned-runs.md; maestro-architecture/sub-concepts/herdr-relay.md; apps/maestro/.claude/skills/plugin-libs-parity/sub-concepts/epic-bundle.md.

## The 19 reports: one row per gap or field

| Report | Gap or field | Outcome | Where / reason |
| --- | --- | --- | --- |
| 413 | Plain grep claimed refused | Obsolete | repl-code.ts READ table admits `grep`, `rg` |
| 413 | Channel test on every call (247) | Covered | maestro-architecture sub-concepts/epics-and-workers.md (413 replaces 247) |
| 413 | Field MAESTRO_CHANNEL_FLAG=unknown | Covered | epics-and-workers.md ("Channel flag: ON\|OFF\|UNKNOWN") |
| 378 | git show REV:path refused | Obsolete | round7 sweep admits `git show HEAD:path` |
| 378 | maestro-manager loads-once rule | Left out | plugins/maestro/skills/maestro-manager is a published plugin file |
| 428 | git grep with pathspec refused | Obsolete | admitted (`git grep -- apps`) |
| 428 | Open items: landing and reply wording | Left out | task-queue and landing skills are outside this task's list |
| 369 | lint-file refused; checklist unclear | Fixed | maestro-review-checklist SKILL.md line and sub-concepts/confined-commands.md |
| 369 | --claude-launcher opt-in | Covered | installing-maestro sub-concepts/sandbox-allow-list.md (line 48) |
| 369 | claude-session-bridge line 129 | Left out | claude-session-bridge skill is outside this task's list |
| 290 | Hook delivery and stand-down (guard-design) | Covered | guard-design sub-concepts/gate-config-and-hooks.md row 32 |
| 290 | hook-arbitration / hook-delivery outdated | Covered | installing-maestro sub-concepts/hook-arbitration.md, hook-delivery.md (checked against hook-arbitration.ts projectOwnsHook and pluginCopyStandsDown) |
| 290 | Protected projects: bump, update, reload; behind warning | Covered | updating-maestro SKILL.md, "Protected projects run hooks only from the plugin" |
| 290 | Unprotected projects keep .claude/scripts form | Covered | updating-maestro SKILL.md (path 1 and the protected section); installing-maestro hook-delivery.md unprotected list |
| 290 | Container hook path | Covered | workers-and-landing sub-concepts/container.md (MAESTRO_WORKER_HOOKS) |
| 316 | Shell rules, built text, expansion | Covered | guard-design sub-concepts/shell-scripts.md |
| 316 | Refactor gap 2: shellStdin rule as review check | Covered | shell-scripts.md line 26 |
| 316 | approvalGuardHit test gap | Covered | guard-design SKILL.md "Testing a guard change" item 7 |
| 316 | task-queue writeAtomic | Left out | task-queue skill is outside this task's list |
| 325 | Brace recursion gap (322) | Covered | shell-scripts.md row 36 (328) |
| 325 | Backend gap 2: `cat f \| bash` without file name | Covered | shell-scripts.md line 70 (accepted limits) |
| 325 | Reviewer gap: brace expansion before globbing | Covered | shell-scripts.md row 35 |
| 329 | MAESTRO_APPROVALS_DIR in env pin | Covered | test-maestro references/hook-script-tests.md. Open: frontmatter `name: test-maestro-desktop` differs from the directory name; not renamed here |
| 329 | Docker Desktop virtiofs file readlink | Covered | no-follow-fs.ts confirmEntryFd (line 150) and guard-design sub-concepts/unsandboxed-writes.md line 8 |
| 329 | NOT ready refusal | Covered | workers-and-landing sub-concepts/container.md (prepareNotReady) |
| 330 | finish-worker pinned exclusion | Fixed | guard-design sub-concepts/pinned-runs.md (protected-plugin.ts EXCLUDED_IDS line 54, pinned form line 83) |
| 330 | docker-merge and finish-worker host commands | Covered | workers-and-landing sub-concepts/host-commands.md |
| 330 | close requires w<n>:p<n> | Fixed | maestro-architecture sub-concepts/herdr-relay.md line 50 now `w<id>:p<id>`; herdr-client.ts HERDR_PANE_ID accepts letters and digits |
| 330 | Field PINNED_COMMANDS_MIN_VERSION | Covered | updating-maestro SKILL.md, "The version floor for pinned commands (319)" |
| 330 | maestro-manager SKILL update | Left out | plugin file, not editable here |
| 334 | installer-writes.md pointer | Covered | installing-maestro SKILL.md files table |
| 334 | HOOK_SCRIPT_NAMES uninstall note | Left out | uninstall script-name list is code detail; no skill edit in this run |
| 350 | Project agent with fork record forks under new name | Covered | agents-view sub-concepts/forking-a-global-agent.md (agent-card.tsx forkRecorded) |
| 350 | workflow-view adds project agents via forkable-agents.ts | Obsolete | workflow picker no longer forks (351); forkable-agents.ts is not used by workflow-view |
| 363 | MANAGERS_POLL_MS 5000, one app-wide poll | Covered | managers-rail SKILL.md line 171 (15_000 fallback) |
| 363 | herdr-events.ts app-only, herdr-client.ts bundled | Covered | managers-rail SKILL.md lines 24-25, 295; plugin-libs-parity sub-concepts/epic-bundle.md (bullet added) |
| 373 | stops_shown base behaviour | Covered | maestro-architecture sub-concepts/next-action.md |
| 373 | New stop-instructions lib for plugin-libs-parity | Covered | plugin-libs-parity SKILL.md bundle table, sub-concepts/other-bundles.md line 57 |
| 398 | Step 1 manager-question clause | Covered | maestro-architecture sub-concepts/step-gates.md |
| 398 | Gap 1: worker-coverage.ts files-table row | Covered | workers-and-landing SKILL.md files table |
| 398 | gate-project bundled via worker-coverage | Fixed | plugin-libs-parity sub-concepts/epic-bundle.md (bullet added) |
| 398 | worker-question-gate row names step1ManagerQuestionNote | Fixed | workers-and-landing SKILL.md, worker-question-gate row |

Code locations checked: apps/maestro/src/core/repl-code.ts (TOOLS, JUST with CHECK_RECIPES incl. typecheck, GIT, READ, sedFits, shellSegments, bashRefusal, `$` and Skill refusals); hook-arbitration.ts (projectOwnsHook, pluginCopyStandsDown); plugin-entries/maestro-epic.ts:176; herdr-client.ts:60 (HERDR_PANE_ID); protected-plugin.ts (EXCLUDED_IDS); no-follow-fs.ts:150 (confirmEntryFd); agent-card.tsx (forkRecorded).

## Code issue found, not changed

- `worker-delivery.ts:415` has its own `HERDR_PANE_ID` (`[A-Za-z0-9]+`, unbounded) while `herdr-client.ts:60` uses `{1,32}`. The two pane-id rules differ; report to the builder.
