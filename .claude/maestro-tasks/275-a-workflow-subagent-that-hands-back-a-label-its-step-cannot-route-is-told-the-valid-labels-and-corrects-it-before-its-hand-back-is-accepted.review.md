# Task 275 — manager review brief (round 1)

## Goal

A new PreToolUse hook, `maestro-handback-gate`, matched on `SubagentHandback|SendMessage`, refuses a workflow subagent's hand-back at the call in three cases: its label fits no edge (e.g. `HANDOFF: done`), it has no HANDOFF line, or it is a FAIL verdict ending `HANDOFF: success`. Each hand-back is refused at most once per run, and the deny reason names the label written and every label the step accepts.

## Deviations

- One more scribe label is never refused: `test change needed that scribe cannot make`, which `agents/scribe.md` also documents as deliberately unrouted. As with plain `partial`, it is exempt only for the scribe and only where no edge fits it.
- A SendMessage with a malformed HANDOFF line (e.g. `HANDOFF success`) counts as a hand-back, following the stop hook's existing rule, and is refused as label-less.
- The gate also skips a main session started with `--agent`, which has an agent_type but no agent_id. This is one of the ticket's fail-open cases.

## Decisions

- The once-per-run mark is stored in `session.json` as `handback_refusals[agent_id]`, with `run_since` equal to the stop hook's `runStartedAt`. SubagentStart clears it, so a resume clears it. The mark is written before the deny: if the write fails, the call goes through.
- A refused call is recognised in two ways: by the tool_result marker `[maestro-handback-gate]`, and by the `tool_use_id` saved in the mark. `scanRun`, the stop hook's wait, `runProfile` and `handoff-issues` all skip a refused call.
- `success` is listed only when a success edge exists, and `blocked` is always listed.
- Manager direction from 239 is covered by tests: the ` (<builder>)` suffixed PARTIAL labels route exactly, and a bare `partial` with one PARTIAL edge is a near miss, so it is never refused. A bare `partial` against two builder edges fits both, so it is refused with both labels listed.
- The plugin copy of the hook stands down when the project registers the hook itself (installed mode).

## Touches

- New: `apps/maestro/src/core/handback-gate.ts`, `plugins/maestro/scripts/maestro-handback-gate.js`, `apps/maestro/test/core/handback-gate-275.test.ts`
- Changed: `handoff-label.ts`, `types.ts`, `plugin-entries/maestro-session.ts`, `hook-registrations.ts`, `install.ts` (HOOK_SCRIPTS, which feeds the runtime assets), `maestro-install.js`, `maestro-subagent-log.js`, `maestro-task-status.cjs`, `hooks/hooks.json`, the generated `lib/maestro-session.cjs`, and `plugin.json` 0.16.61 → 0.16.62
- Still to come: the maestro-architecture docs (scribe step), `pnpm refresh:runtime` (user), and the live check (user)

## Sibling impact

- 239: merge order is unchanged (239 first, this branch rebases). The rebase overlaps on `handoff-label.ts`/`handoff-check.ts` and the regenerated `maestro-session.cjs`, which is rebuilt, never hand-merged.
- Other open plugin tasks (213, 238, 273, 274): the version, the libs and the mirrors overlap. Whichever merges second rebuilds.

## Commit request (task branch task-275, on top of 58bc5d0a)

Files: the 24 paths in `git -C /home/superadmin/gits/maestro-task-275 status --short`, all made by this task. They are:
- the code and tests listed under Touches;
- the refreshed `.claude/scripts` mirrors and the new `maestro-handback-gate.cjs`;
- `.claude/settings.json` (adds only the PreToolUse `SubagentHandback|SendMessage` entry for the gate);
- `.claude/maestro.json` (runtimeVersion 0.16.61 → 0.16.62 only);
- the maestro-architecture `hooks.md` and `handoff-contract.md`, `guard-design/SKILL.md` (1.0 → 1.1) and `scribe-output/guard-design.ast.json`.

Verified on the working tree: `pnpm --filter maestro typecheck` clean; vitest `handback-gate-275` + `parity` 88/88; 20 related handoff/interim/registration files 488/488; `interim-stop-160-gaps` + `qa-probes-187-round3` passed (5 expected-fail); lint clean. Full verification left to the landing (it runs after the rebase onto main, 7bd98943 with 239).

Live checks (user): installed mode, run 1 found a defect, now fixed; installed mode, run 2 and plugin mode, run 3 both observed the refusal with the full label list; Docker worker unverified. Raw results: `.claude/maestro-tasks/notes/275-live-checks.md`.

After this commit: rebase onto main, take the next free plugin patch version, rebuild the libs (the user runs refresh:runtime), and a second commit for those, which gets its own approval.

Proposed message:

```
feat(maestro): refuse an unroutable workflow hand-back once, listing the labels its step accepts (275)

A PreToolUse hook (maestro-handback-gate) on SubagentHandback|SendMessage
denies a workflow subagent's hand-back whose label has no route, has no
HANDOFF line, or is FAIL ending success. The deny reason names the label
written and every label the step accepts (from the same judgeRoute the
gate uses; success always listed). Refused at most once per run: the mark
lives in session.json handback_refusals and SubagentStart clears it. A
refused call is never read as the run's hand-back by the stop hook,
handoff-issues or the post-mortem digest. Fails open on everything it
cannot judge. Registered in hooks.json, both installers and runtime
assets; docs in maestro-architecture hooks and handoff-contract.
Plugin 0.16.62.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Questions

- Is the extra scribe exemption (`test change needed that scribe cannot make`) acceptable, or should the gate judge it like any other label?
- None of the three live checks (plugin, installed, Docker) has been run yet. The user will run plugin and installed mode with their login. Is marking Docker as unverified acceptable?

## Commit request 2 (amend the rebased commit's message, task-275 at c15802d0)

The task branch has been rebased onto main 5c8fa13e (ef5fa9e5 included) as c15802d0, with plugin 0.16.66. This request is only to amend that commit's message, whose last line still says "Plugin 0.16.62", to "Plugin 0.16.66". No file changes. The full verification (`tested`) runs on the amended commit, then the merge request follows.

Rebase conflicts, all version numbers:
- plugin.json: 0.16.66.
- maestro.json: main's file kept, runtimeVersion 0.16.66.
- guard-design SKILL.md: 2.1, which is main's 2.0 plus the 275 paragraph.
- guard-design.ast.json: main's copy, re-extracted.

Checks after the rebase:
- Libs rebuilt from source: identical.
- Type check: clean.
- 395/395 across 22 files: the gate, handoff-label, interim-stop, interim-settle, install, 239, handoff-issues, hook-registration-parity and parity tests.
- The user ran refresh:runtime: nothing changed, runtimeVersion 0.16.66.
- After the refresh, parity and the gate tests: 88/88.
- Full verification: left to the landing.

Live checks, all run by the user (Samuel) in their logged-in Claude Code. The raw results are in .claude/maestro-tasks/notes/275-live-checks.md:
- Run 1, installed mode, before the fix: the gate refused HANDOFF: done but listed only blocked, so the subagent handed back a false blocked. That is the defect; it was fixed with judgeRoute, and success is now always listed.
- Run 2, installed mode, after the fix: "The hand-back gate refused the HANDOFF: done line you asked for, because this step in workflow "Review" only accepts HANDOFF: success or HANDOFF: blocked." The subagent then ended blocked, by its own choice. session.json handback_refusals entry abf310328569db1b8: label done, kind unrouted, tool_use_id toolu_019QjBQ9PNZWQhS45ZfbmRD2, at 2026-12-13T13:04:08.922Z.
- Run 3, plugin mode, in the throwaway project /tmp/maestro-275-probe with --plugin-dir pointing at the branch's plugin: "It said HANDOFF: done is not a route this step accepts in the "Review" workflow; it accepts only HANDOFF: success or HANDOFF: blocked." The second done went through, as once per run requires. Entry a39afb8e6ec5aa72d: label done, kind unrouted, tool_use_id toolu_01NVJSn58RdKDdKjG1Ucp35o, at 2026-12-13T13:10:56.978Z.
- Docker worker: unverified (verdict m003).

Amended message: the same as Commit request 1 above, with its last body line changed to "Plugin 0.16.66."

## Commit request 3 (rebase onto 616e9b4e with 225, then the version bump amended in; task-275 at 041b8b3409e910d2e2bda5c6ad6d987b5d9e3f3d)

The user rebased task-275 onto main 616e9b4e, which includes 225 at 0.16.66. There were no conflicts, and the result is 041b8b34. Main already carried an identical 0.16.66 bump, so 275's own bump merged away. This request amends 041b8b34 with two changes:
- plugins/maestro/.claude-plugin/plugin.json: 0.16.66 to 0.16.67.
- .claude/maestro.json: runtimeVersion 0.16.67, written by the user's refresh:runtime. Its only diff is that line.

The message is commit request 1's, with "Plugin 0.16.67." as its last line.

Checks run on the working tree after the refresh:
- refresh:runtime: libs rebuilt, no mirror or hook changes, runtimeVersion 0.16.67.
- Type check: clean.
- vitest, 272/272 across 9 files: parity, orchestrator-template-commands (225's), handback-gate-275, handoff-label-*, interim-stop-160-gaps, hook-registration-parity, install, handoff-issues-resolved.
- Full verification: left to the landing. The user runs `tested` outside the sandbox on the amended commit. The sandboxed run on 1b5d20bf failed only on 281's hard-coded /tmp path (task 301, p002).

Live checks: unchanged from commit request 2. All were run by the user (Samuel); the raw results are in .claude/maestro-tasks/notes/275-live-checks.md.

## Merge request (task-275 at a4c17e094925c9aa64e42a4086a40b7cf34a635e into main)

Full verification green on it: the user ran `tested` outside the sandbox on a4c17e09 with base 616e9b4e; VERIFY PASSED. The epic report is r009.

merge-plan: MERGE-PLAN READY. task-275 is BEHIND 2 main, and the merge is clean. The 2 commits are epic bookkeeping only: b7ee7b75 (state.json) and 0ed0bb68 (the task 303 file).

BOOKKEEPING (the merge commits these itself): the r008 and r009 inbox files, the agent-hand-offs post-mortem.json and state.json, host-workers EPIC.md, and this review file.

STEP 1 merge, which is SANDBOX-BLOCKED, so the user runs it with !:
CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 275-a-workflow-subagent-that-hands-back-a-label-its-step-cannot-route-is-told-the-valid-labels-and-corrects-it-before-its-hand-back-is-accepted.md

The merge uses --no-ff, removes the worktree, deletes the branch and records the landing. The branch changes host-run files: .claude/settings.json, .claude/scripts/*, .claude/maestro.json and .claude/skills/*.
