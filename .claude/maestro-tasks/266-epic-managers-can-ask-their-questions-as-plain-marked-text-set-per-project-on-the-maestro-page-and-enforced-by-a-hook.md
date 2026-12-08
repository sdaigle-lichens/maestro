# Epic managers can ask their questions as plain marked text, set per project on the /maestro page and enforced by a hook

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A per-project setting `manager_plain_questions` in maestro.json (true only; absent or anything else is off) with one reader next to the other manager settings, written only through its own config save slice (its own merge arm, never another slice's), and a toggle card on the /maestro page beside the manager-channels card with its own read/set IPC pair. When it is on, an epic manager asks the user every question as a plain message instead of the question menu: a fixed marker line first (one constant, owned by this task, that the app's rail and page later read to tell a question from a status update), then the question, numbered options, an invitation to answer with a number or in its own words, and then it ends its turn. While a marked question is unanswered, the manager restates it (or says it is still open) at the end of every later turn, so a report handled in between never buries it. Enforcement is a new PreToolUse hook on AskUserQuestion, modelled on the worker question gate (`maestro-worker-question-gate.js` and its core logic): in a session whose id equals an epic's `manager.session_id`, with the setting on, it refuses a question and tells the manager to ask in the plain marked format. It leaves alone every approval question the human-review gate owns (the marked approval-escalation question and the answer to a worker's approval request), because that gate signs a user approval only from a menu answer, and it fails open on any error of its own. This covers questions asked from other skills the manager runs in its own context (team meeting, to-maestro-tasks, boundary skills), not only the maestro-manager skill. The maestro-manager skill text describes the format and the restating rule. Includes: the hook script and its core logic in the app, the plugin hooks.json entry, the project-local registration and `.claude/scripts` mirror through the runtime refresh, hook arbitration, the plugin version patch bump (a new entry under an existing hook event), regenerated plugin libs, the parity test, tests, and the maestro-config-model concept skill's settings table.

## Acceptance criteria

- [ ] Toggling the card writes or removes only `manager_plain_questions` in maestro.json; every other key is untouched (slice test).
- [ ] With the setting on, an AskUserQuestion in the epic's manager session (identified by session id, so a renamed manager is still covered) is refused with the plain-format instruction, including one asked while running another skill such as the team meeting; with it off, nothing changes.
- [ ] The marked approval-escalation question and the approval-request answer still open as menus in both modes, and the human-review gate still records the signed user answer.
- [ ] The hook fails open: a broken or stale bundle allows the question (test).
- [ ] A plain question starts with the marker constant, and the skill says to restate an open question at the end of later turns.
- [ ] The hook is registered in the plugin's hooks.json and in a project-local install, arbitration lets only one copy run, the plugin-lib parity test passes after `pnpm refresh:runtime`, and plugin.json is bumped (patch).

## Touched surfaces

- apps/maestro/src/core/types.ts, core/config.ts (reader), the config save slice (new merge arm)
- new core logic for the manager question gate (next to core/worker-question-gate.ts) + core/epics.ts if the session-id lookup lands there
- new plugins/maestro/scripts/maestro-manager-question-gate.js; plugins/maestro/hooks/hooks.json; core/hook-arbitration.ts; core/hook-registrations.ts
- apps/maestro/src/core/plugin-entries/* -> generated plugins/maestro/scripts/lib/*.cjs + .claude/scripts mirrors + .claude/settings.json hooks (via pnpm refresh:runtime)
- apps/maestro/src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts (new data/set pair)
- renderer /maestro route + new settings card
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version; this epic's only plugin bump)
- apps/maestro/.claude/skills/maestro-config-model/SKILL.md
- Owns: the plain-question marker constant (read by the rail and page tasks)
- Other epics: tasks bumping plugin.json and rebuilding libs (e.g. 212, 213, 217) overlap; whoever merges second rebases, rebuilds libs and re-bumps, per `maestro-task-status.cjs merge`

## Blocked by

None — can start immediately

## Manager direction

- (m001) The marker `[maestro-question]` is accepted; 267 and 268 import it from `core/manager-question-gate.ts` directly, so no re-export from `core/index.ts` is needed now.
- (m001) The hook's exemption must be exactly what the human-review gate owns: a question carrying the approval-escalation marker (the gate's own recognition, reused, not a second text heuristic). An unmarked "commit/merge-looking" question is an ordinary question and gets the plain-text instruction, otherwise the rail's badge and the page miss it (epic decision "Approval menus stay menus" covers marked questions only).
- (m001) The host refresh (`pnpm refresh:runtime` in this worktree) is the user's step; the parity test is expected red until then and must be green before the commit stop.

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-08T13:14:16.368Z)

Question:

> Task 266: the backend fix for your m001 direction is in (the gate exempts only the marked approval-escalation question; plugin libs regenerated; plugin.json is 0.16.40). I need the host runtime refresh before the next test round so the parity test can go green. Please relay to the user, who pastes it with the ! prefix:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-266 refresh:runtime
>
> I will wait until it is said to have run, then re-run the parity test and the full suite before asking for the commit stop.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-266 refresh:runtime on the host and says it finished. Re-run the parity test and the full suite, then continue to the commit stop.
