# 380: options for a Docker worker's host refresh:runtime

Options note only. No code, skill, rule, setting or plugin file changes, and no version bump. The user's pick becomes a follow-up ticket.

## Answer first

Only option (1) removes the user's answer as the gate, and it runs worker-written code unsandboxed. Option (4) keeps today's `!` turn. Options (2) and (3) keep the user's gate, but they cover fewer cases than they sound. The question is at the end.

One fact changes the comparison: today's `! pnpm --dir <worktree> refresh:runtime` already runs the worker branch's own scripts on the host. Every option below runs that same code. What differs is the gate and the sandbox exclusion.

## 1. What each refresh hand-off refreshed

Every hand-off came from `refreshRuntimeWords` (`apps/maestro/src/core/worker-runtime.ts:347`). The item text says what the refresh had to write.

| Kind | Items | What the refresh had to write (evidence) |
| --- | --- | --- |
| A. Lib bundles and `.claude/scripts` mirror copies | p001, p011, p014, p015, p033, p041, p059, p062, p067 | Regenerated `plugins/maestro/scripts/lib/*.cjs` and their `.claude/scripts/` copies. p062 and p067 name the libs (two, and lib plus script mirrors). p033: a conflicted mirror kept its conflict markers until the user ran it. p001 (333) also named the rebuilt `maestro-rule-move.cjs` bundle. p011, p014, p015, p041 and p059 name only the mirrors or the changed sources (235's request lists the libs and scripts). |
| B. Mirror plus a managed region of `.claude/skills/maestro/SKILL.md` | p005, p006, p028 | p005: the STEPS region after a one-clause template fix (333's second request). p006: the orchestrator description region, after `maestro-skill-regions.cjs` changed (278's request). p028: rendered STEPS plus the mirror (343). |
| C. Only the `runtimeVersion` stamp | p061 | Parity already passed on a hand-matched copy. The refresh changed only `.claude/maestro.json` `runtimeVersion` (375). No file needed it. |
| D. `settings.json` hook write | p032 (listed separately) | Not a refresh need. The install wrote 29 Maestro hooks into the tracked `settings.json` (348). Resolved by task 353's strip and the 382 decision (the user picked (i)). See `.claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md`; not restated here. |

Counts: A 9 items, B 3, C 1, plus p032 in D. Every A and B item was a stale mirror when it was raised. Option (3) could therefore have accepted only C.

Cost of each hand-off (367 note, section 2): about 200 tokens of instruction, a request note of 650 to 1,131 bytes, an inbox entry of 1 to 2.5 KB, and one user turn.

## 2. Facts the options rest on

- **The refresh runs the checkout's own code.** `pnpm --dir <worktree> refresh:runtime` runs that worktree's `scripts/refresh-runtime.mjs`, then `apps/maestro/scripts/build-plugin-libs.mjs` (esbuild, tsconfig pinned), `maestro-install.js` (loads its `./lib/*.cjs` siblings) and `maestro-render-orchestrator.cjs`. In a worktree these are the worker branch's files, written by the container worker.
- **What it writes.** The `lib/` bundles, the `.claude/scripts/` mirrors, the managed regions of `SKILL.md`, `.claude/settings.json` (hooks stripped again by 353), `.claude/maestro.json` `runtimeVersion`, and the `.claude/handoffs/` and `.claude/reports/` seeds (header of `refresh-runtime.mjs`).
- **The container's protections.** `.claude/scripts` and `.claude/settings.json` are read-only in the container (`READONLY_PATHS`, `worker-runtime.ts:86-89`). The 2026-12-06 decision keeps them so: `manager-worker-messaging/EPIC.md:119` reads "the host merge still cannot write `.claude/scripts/lib` (both protections stay)". `token-saving/EPIC-decisions.md` records that the hand-off for Docker workers stays on the same basis.
- **docker-merge.** A sandbox exclusion (`protected-plugin.ts` `EXCLUDED_IDS`, `ENTRY_SHAPE`) that runs `maestro-task-status.cjs --project <main> docker-merge` from the installed plugin, pinned to the main checkout. Git only, no worker code. Gate: the merge approval, "the user here, or an `APPROVED` record" (`runtime-instructions.ts:41`).
- **Exclusion rule.** A sandbox-excluded command must name a file that no worker can write or rename at any level: the installed plugin, never the worktree (`guard-design` row 7). An exclusion that names a worktree script breaks this rule.

## 3. The options

| Option | Runs on host | Code comes from, written by | Can write | Whose answer allows it | Reopens | Guarded files it would touch |
| --- | --- | --- | --- | --- | --- | --- |
| (1) Manager runs the refresh after its review passes, via a narrow sandbox exclusion | The four worker-branch files above, unsandboxed, as an exclusion | The worker branch (container-written): `refresh-runtime.mjs`, `build-plugin-libs.mjs`, `maestro-install.js`, `maestro-render-orchestrator.cjs` | Everything the refresh writes (A to C), plus whatever the worker-written install code chooses, with the user's full host rights | The manager's review pass. No user answer | 2026-12-06 (the unsandboxed run is the host write the decision keeps out of `.claude/scripts`); 367 section 2 (the hand-off stays); the exclusion rule (row 7) | `protected-plugin.ts`, `maestro-sandbox-allow.cjs`, `user-settings-files.ts`, `worker-runtime.ts` (the commit-stop text), and the new helper if it lands in `plugins/` |
| (2) Host script from the main checkout regenerates the mirrors from the worktree's sources | A main-checkout script, run by the user with `!`, or by a new exclusion | Main's trusted scripts (the installed plugin, pinned to main). The worktree's sources are read as data: esbuild parses the `.ts`, and `hooks.json`, the template and `maestro.json` are read as files | The same files as today, built by main's code. Worker-written data (for example `hooks.json`) flows into the mirrors and the install's settings write | The user's answer for each run (`!`), or a new standing answer if an exclusion is added | 2026-12-06 (the mirror write from the host, which the decision keeps out of `.claude/scripts/lib`); 367 section 2 | `protected-plugin.ts`, `maestro-sandbox-allow.cjs` (if an exclusion), `user-settings-files.ts`, `worker-runtime.ts`, and the new main-side script if it decides a write |
| (3) The commit stop accepts mirrors proven identical | Nothing new | The proof runs either in the container (the worker branch's code) or in the host's approval step (main's code). Host-side is the safer place | Nothing. It accepts a commit whose mirror bytes equal the generator's output | The user's answer to change the commit-stop rule, plus the commit approval | 367 section 2 (the hand-off stays); the 2026-12-06 hand-off decision in `token-saving/EPIC-decisions.md`. It does not make `.claude/scripts` writable | `worker-runtime.ts` (`refreshRuntimeWords` and the commit-stop gate), `landing-guards.ts` if the check runs on the host. The parity test changes too, which routes to `test` |
| (4) Keep the hand-off as it is | The user's `!` line, as now | The worker branch (the same code as option 1) | Same as option 1 | The user's own `!` command | Nothing | None |

Effect by item kind: option (1) and option (2) cover A, B and C. Option (3) covers only C (p061). Option (4) covers none of them and keeps the 13 user turns in the token-saving epic (2026-12-17 to 12-19).

### How option (1) differs from docker-merge

- **docker-merge** runs one fixed git command, from the installed plugin pinned to the main checkout. It runs no worker code. It is allowed only after the merge approval (the user, or an `APPROVED` record).
- **Option (1)** runs four files from the worker's branch, unsandboxed, and writes the worker's output into the tree and the user's settings. The user's merge answer is removed as the gate. The manager's review becomes the only gate.
- **Conflict with row 7.** A narrow exclusion that names one of the worker's own scripts is what row 7 forbids. The only form that fits the rule names an installed-plugin script, which then runs the worktree's build code. That is option (1) with a different name, and it still needs a guard-design review.

## 4. Question for the user

1. Which option do you pick? Reply with the number.
   - (1) The manager runs the worker branch's refresh on the host after its review passes, through a narrow sandbox exclusion. This removes the user's merge gate and runs worker code unsandboxed.
   - (2) A main-checkout host script regenerates the mirrors from the worktree's sources. It runs main's code over worktree data, and each run needs your answer or a new standing exclusion.
   - (3) The commit stop accepts mirrors proven identical. This covers only the stamp-only case (p061).
   - (4) Keep the hand-off as it is.

The pick becomes a follow-up ticket. Nothing changes until then.

## Decision

2026-12-20: the user picked option (2), a host script from the main checkout that regenerates the mirrors from the worktree's sources without running any worktree code, under a narrow exclusion the user grants once. The manager writes the follow-up ticket.

---

Verified against code and records: `.claude/epics/token-saving/post-mortem.json` and `post-mortem-archive.json` (items p001 to p067); `.claude/epics/token-saving/EPIC.md`, `EPIC-decisions.md`; `.claude/epics/manager-worker-messaging/EPIC.md` (lines 119 to 120); `.claude/maestro-tasks/notes/367-context-cost-of-epic-and-worker-files.md` (section 2); `.claude/maestro-tasks/notes/382-hook-strip-and-hookdelivery.md`, `235-refresh-runtime-request.md`, `278-refresh-request.md`, `333-refresh-question.md`, `333-refresh-question-2.md`, `348-settings-question.md`; `.claude/skills/guard-design/guarded-files.txt`; `apps/maestro/src/core/worker-runtime.ts`, `protected-plugin.ts`, `runtime-instructions.ts`; `scripts/refresh-runtime.mjs`; `apps/maestro/scripts/build-plugin-libs.mjs`; `plugins/maestro/scripts/maestro-install.js`, `maestro-render-orchestrator.cjs`, `maestro-sandbox-allow.cjs`; the `guard-design`, `workers-and-landing`, `updating-maestro` and `installing-maestro` SKILL.md files (searched for specific facts).
