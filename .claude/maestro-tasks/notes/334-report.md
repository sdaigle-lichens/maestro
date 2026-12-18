# Task 334 report: maestro-install, -update, -uninstall tightened

## 1. Sizes (bytes, `wc -c`, final)

| File | Before | After | Change |
| --- | ---: | ---: | ---: |
| maestro-install/SKILL.md | 38318 | 23675 | -14643 |
| maestro-install/references/installer-writes.md (new) | 0 | 5637 | +5637 |
| maestro-install/references/sandbox.md | 18009 | 17749 | -260 |
| maestro-install/references/formatter-ignore.md | 2945 | 2828 | -117 |
| maestro-install/references/herdr.md | 21080 | 21080 | 0 |
| maestro-update/SKILL.md | 25994 | 18461 | -7533 |
| maestro-update/references/workflow-drift.md | 3637 | 3113 | -524 |
| maestro-update/references/frontmatter-trap.md | 1528 | 1544 | +16 (step-number fix) |
| maestro-update/references/forked-agents.md | 1624 | 1624 | 0 |
| maestro-uninstall/SKILL.md | 13196 | 8647 | -4549 |
| **Total** | 126331 | 104358 | -21973 |

The text a session loads on every run (the three SKILL.md files) went from 77508 to 50783 bytes (-34%). No frontmatter changed: every diff starts after the closing `---`. `plugins/maestro/.claude-plugin/plugin.json`: 0.16.108 -> 0.16.109 (patch).

## 2. What was removed, and where it still lives

| Removed from | What | Where it still lives / why it is safe |
| --- | --- | --- |
| install step 6, update step 2 | The long descriptions of what the installer writes: hook forms (protected/not), channel allow rules and why, worker-folder and launch-record sandbox entries, the three ignore modes' exact writes and paths, the six- vs three-workflow seed, existing-config repair rules, the runtimeVersion stamp, the full summary-field list, the downgrade refusal shape. Both skills repeated most of it. | New `maestro-install/references/installer-writes.md`, linked from install step 6 and update step 2 with the condition "read it when the user asks what changed, or a summary field is not explained here". The decision-driving parts (every refusal, EPERM handling, `orchestratorSkill.action` incl. `migrated`/.bak, hooksProtected/hooksWhy/oldFormWorktrees, gitExcludeMigrated hand-made, skillListsSeeded/landingSkillMigrated) stay in the skill bodies. |
| installer-writes.md | Its own worker-folder/launch-record detail | Points to sandbox.md "The workers cache entry (added by the installer)", which already had it. |
| install intro, step 1 | "Not everyone on a project wants Maestro, so decide first how it is tracked"; the long "When to prefer the desktop app" paragraph | Shortened to one sentence. All four step-1 branches and the question text with its three options are kept verbatim. |
| install steps 2-4 | Rationale sentences repeated around the detection rules (why infra is exclusive was kept in one clause), the second explanation of why multiSelect cannot pre-tick, repeated "never fail the install" asides | Each rule kept once. All catalog-size branches (<=4, >4, empty), the add-offer, the Customize full-list rule, seededAgentNames coverage incl. the infra-only case kept. |
| install step 5 / update step 1 | Repeated explanation of sandbox-hidden user settings and herdr binary | Kept once per skill (each skill runs standalone). |
| install Notes | The SubagentStart injection detail (loaded_skills/referenced_skills naming, exits silently...), "a present `maestro.md` is never overwritten" (obsolete: see round 2) | The hook's behaviour is runtime behaviour, not an install decision; the note keeps "skills reach subagents through SubagentStart, prefer one instance per agent type". |
| update step 5 | Long explanation of why user-scope plugins are unconfirmed under the sandbox | Kept as one parenthesis; every relay rule (unconfirmedNote line, the `! node` command verbatim, never edit maestro.json, start_skills suggestion, empty case) kept. |
| maestro-update/references/workflow-drift.md | The prose list of the four offered routes, and its "Applying a change" section | HEAD's update SKILL.md step 8 already had the four-route table; workflow-drift.md now points to that table and keeps only the builder definition and the no-offer condition. "Applying a change" is covered by step 8: never apply a change or offer to overwrite; changes go through the app's workflow view or the `update-workflow` skill. (Step 8's own prose around the table was tightened; the handoff-detail resolution order was restored in round 2.) |
| uninstall intro / step 3 | The four user-owned stores were described twice (intro and step 3); three near-identical per-directory bullets | One list in the intro; step 3 is one rule over the three JSON objects. |
| uninstall Notes | Developer-facing notes (`uninstallRuntime()`, `apps/maestro/src/core`, `HOOK_SCRIPT_NAMES`, `060`, the list of hook events in the plugin's hooks.json) | Developer documentation does not belong under plugins/ (plugin-publishing rule); it lives in .claude/skills/installing-maestro. The user-facing edge case (the app refuses an unparseable settings.json, the script silently skips the hook removal) is kept. |
| uninstall Notes | The "(formerly `/install`)" label on the desktop app's `/maestro` route | A historical route name changes no decision; the note names the current route. |
| uninstall step 2 | The separate `--purge` example code block | Replaced by "with `--purge` appended" on the one default command; step 3 keeps the full `--purge --delete-*` block. |
| sandbox.md "workers cache entry" | One long paragraph pair | Same facts as two bullets. |
| formatter-ignore.md | Tracked-ignore-file bullet restated the ignored-mode case | Folded into "in every ignore mode". |

Fixed while there: frontmatter-trap.md said "re-run step 1 of this skill" to re-copy the orchestrator; the installer is step 2.

## 3. Deliberately not cut

- **herdr.md**: a user-facing setup guide the user reads directly (the skills tell them to). Each section covers a different setup (install, integration, sandbox socket, Docker workers, image fragment, skipped plugins, secrets, credentials, compose services), its security warnings are deliberate, and two of its headings are link targets pinned by worker-docs-291.
- **sandbox.md** apart from the workers-cache section: user-facing, one fact per paragraph; headings are anchors pinned by worker-docs-291 and cited by other skills ("A host worker is not isolated...", "The herdr opt-in (`--herdr`), a sandbox escape", the `worker-worktree *` paragraph task-claims.md cites).
- **forked-agents.md**: already minimal; every line is a user decision or a verdict to relay.
- Every `AskUserQuestion` text and option list, every "Never run `--apply` yourself" and `! <applyCommand>` instruction, the commandsProtected/commandsWhy rule, every refusal (config, ignore-mode, downgrade with `--allow-downgrade` only on explicit request), every report item of install step 9, update step 9 and uninstall step 4.
- The safety repetition of "never run `--apply`/`--remove` yourself" in both skills and sandbox.md: each is read on its own.

## 4. Tests (final)

Tests changed (both by @test, in `apps/maestro/test/core/protected-copy-floor-319.test.ts`, describe "334"):
1. Added: "the install skill says that anything beyond the seed is not edited by the installer". It guards the rule that the installer edits nothing past the seed (the "This is not an editor" note in maestro-install/SKILL.md Notes).
2. Added in round 1, then removed: "a re-run states that a present maestro.md is never overwritten". Nothing installs `maestro.md`: `rg "maestro\.md"` over `plugins/maestro/scripts/`, `plugins/maestro/templates/` and `apps/maestro/src/` finds no match, and `git log -S` on those paths finds no commit.

No existing assertion was changed. The describe title still says "keeps its re-run and not-an-editor guarantees"; renaming it is a test edit, which the backend may not make, so it is left for @test.

Results:
- @test: the 16 skill-text files, 462 tests passed.
- @reviewer: 36 files, 1011 tests passed.
- Backend, final: the 52 test files that name maestro-install, -update or -uninstall (`rg -l "maestro-(install|update|uninstall)" apps/maestro/test`), 52 passed, 1644 tests passed.
- `pnpm --filter maestro check`: pass. Typecheck, lint, parity: not applicable (markdown and plugin.json only).
- Full suite: left to the landing.

## Round 2 and 3 restorations

- install Notes: **This is not an editor.** The installer seeds a starting graph and edits nothing past it; changes go through the canvas, or a hand edit plus `/maestro-update`.
- install Notes: "Instances are project-scoped and may appear in several workflows".
- update step 8: each offered route is bounded by its handoff details, "resolved like any route: project file, global store, bundled seed".
- update step 5: "a permission error; an unparseable file does not count" as unreadable, and "A plugin with no install record, or one a readable project settings file switches off, still is [reported dangling]".
- uninstall intro: what `.claude/maestro_sessions/` holds (each session's log, active workflow and step-label ledger).
- Not restored: "a present `maestro.md` is never overwritten" (obsolete; evidence above).

## Round 4: installer-writes.md tightened on its own (7802 -> 5637 bytes, -2165)

| Removed from installer-writes.md | Where it still lives / why it is safe |
| --- | --- |
| "Both skills run the same installer", "a second run adds nothing" | The read-when line names install step 6 and update step 2; "a re-run rewrites no identical file" is kept. |
| Protected hooks: "Each hook fires once, from the plugin. No machine path is written." | update step 2 says each hook fires once, from the plugin. That no machine path is written changes no decision. |
| `oldFormWorktrees` meaning and "running sessions keep their hooks until `/reload-plugins` or a restart" | install step 9 (oldFormWorktrees) and update step 2 (both); the field stays in the summary list. |
| Not-protected list of reasons (missing, disabled, other project, lacks a hook, writable folder) | Implied by the protected conditions, which are kept; `hooksWhy` carries the actual reason to relay. |
| `committed`: "`git rev-parse --show-toplevel`", "any depth, so no per-project `.gitignore`", "a glob added in a newer version reaches an existing install once" | Explanations of the kept facts (repo-root `.gitignore`, the six globs, missing lines appended). |
| `ignored`: "right for worktrees and submodules", "Never committed", "Not a `.claudeignore`" | install step 1's question text says the exclude file is never committed; the rest changes no decision. |
| `maestro-only`: "newer paths and later forks are covered at the next install or update", "comments and blank lines between are fine" | Follow from "rewritten whole on every run" (kept); the hand-made layout definition is kept. |
| "Outside a git repo both refuse (`refused: "ignore-mode"`)" | Install step 6 states the ignore-mode refusal; the refusal line here points to it. |
| Seed shapes (six workflows vs three for exactly `infra`) and why infra has no test/refactor step | Install step 6 states both shapes; the file points to it and keeps what step 6 does not (referenced_skills, project_tags, landing_skill). The infra rationale is explanation only. |
| "`maestro_manager` lists default to empty" | Kept as "not added to an existing object"; the default value changes no decision. |
| "`runtimeVersion` is the only other field written into an existing config", "one warning naming both" | The warning and its fix (`/plugin`, then `/reload-plugins`) are kept. |
| Duplicate worker-folder sentence ("What each is for and what fails without it") | The sandbox.md anchor link (`#the-workers-cache-entry-added-by-the-installer`) is kept and still resolves. |

Kept: every file and setting written, the hook forms with their conditions, all channel rules, every ignore mode with its exact paths and markers, the existing-config repair rules, every summary field, and the refusal shape. The downgrade refusal gained its extra fields (`projectRuntimeVersion`, `pluginVersion`) and the "only on explicit request" rule, so it matches update step 2.

Tests, round 4: protected-copy-floor-319, approval-guard-257, worker-docs-291 (anchor links) and real-project: 4 files, 69 tests passed (64 + 5). protected-copy-floor-319 is the only test that reads installer-writes.md. `pnpm --filter maestro check`: pass. Full suite: left to the landing.
