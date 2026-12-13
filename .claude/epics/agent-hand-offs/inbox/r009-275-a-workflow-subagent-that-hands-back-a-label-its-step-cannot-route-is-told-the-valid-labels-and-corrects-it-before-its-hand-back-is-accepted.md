# Report r009: 275-a-workflow-subagent-that-hands-back-a-label-its-step-cannot-route-is-told-the-valid-labels-and-corrects-it-before-its-hand-back-is-accepted.md

- Task: 275-a-workflow-subagent-that-hands-back-a-label-its-step-cannot-route-is-told-the-valid-labels-and-corrects-it-before-its-hand-back-is-accepted.md
- Written: 2026-12-13T14:04:31.929Z
- From session: agent-hand-offs-275

# 275 done: an unroutable workflow hand-back is refused once, with the labels its step accepts

## Outcome

Commit a4c17e094925c9aa64e42a4086a40b7cf34a635e on task-275, based on main 616e9b4e (which includes 225). Plugin 0.16.67.

A new PreToolUse hook, maestro-handback-gate, runs on SubagentHandback and SendMessage. It refuses a workflow subagent's hand-back once per run when:
- the label has no route;
- the hand-back has no HANDOFF line;
- a FAIL verdict ends with HANDOFF: success.

The deny reason names the label written and every label the step accepts. success is always listed.

The once-per-run mark is kept in session.json handback_refusals; SubagentStart clears it. A refused call is never read as the run's hand-back by the stop hook, handoff-issues or the digest. The gate fails open on anything it cannot judge.

It is registered in hooks.json, both installers and the runtime assets. It is documented in maestro-architecture (hooks, handoff-contract) and guard-design.

## Verified

- Full verification green on it: the user ran `tested` outside the sandbox on a4c17e09 (base 616e9b4e). VERIFY PASSED: `pnpm verify` exited 0.
- An earlier sandboxed `tested` run, on 1b5d20bf, was red only on 281's hard-coded /tmp path. That is task 301 / p002 and not 275's code.
- After the last rebase, on the same tree: type check clean; vitest 272/272 across 9 files (parity, orchestrator-template-commands, handback-gate-275, handoff-label-*, interim-stop-160-gaps, hook-registration-parity, install, handoff-issues-resolved). refresh:runtime: no mirror or hook changes; runtimeVersion 0.16.67.

## Live checks (raw results in .claude/maestro-tasks/notes/275-live-checks.md)

All were run by the user (Samuel) in their logged-in Claude Code.

- Run 1, installed mode, before the fix. The gate refused HANDOFF: done but listed only blocked, so the subagent handed back a false blocked. That was the defect; it was fixed with judgeRoute, and success is now always listed.
- Run 2, installed mode, after the fix:
  - Raw: "The hand-back gate refused the HANDOFF: done line you asked for, because this step in workflow "Review" only accepts HANDOFF: success or HANDOFF: blocked."
  - The subagent then ended blocked, by its own choice.
  - handback_refusals entry abf310328569db1b8: label done, kind unrouted, tool_use_id toolu_019QjBQ9PNZWQhS45ZfbmRD2, 2026-12-13T13:04:08.922Z.
- Run 3, plugin mode, in the throwaway project /tmp/maestro-275-probe with --plugin-dir pointing at the branch's plugin:
  - Raw: "It said HANDOFF: done is not a route this step accepts in the "Review" workflow; it accepts only HANDOFF: success or HANDOFF: blocked."
  - The second done went through, as once per run requires.
  - Entry a39afb8e6ec5aa72d: label done, kind unrouted, tool_use_id toolu_01NVJSn58RdKDdKjG1Ucp35o, 2026-12-13T13:10:56.978Z.
- Docker worker: unverified (verdict m003).

## Findings

- Only the live run caught the terminal-step defect (success missing from the list). A test now covers it.
- Rebases: two, onto 5c8fa13e and then 616e9b4e. All conflicts were version numbers. The libs were rebuilt from source and came out identical.

## Post-mortem

p009 to p013, recorded in agent-hand-offs.

## Suggested ticket changes

None new. The /tmp test fix is task 301.
