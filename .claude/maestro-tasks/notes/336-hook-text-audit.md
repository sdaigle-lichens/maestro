# Task 336: hook text audit

Sorted by size × frequency: SubagentStart fires for every subagent of every run, so its parts come first; Step 0, session start and TaskCreate texts fire once per run or less; guard denials fire only on a refused write.

## Before and after

| Hook text | Before (chars) | After (chars) | When it fires |
| --- | --- | --- | --- |
| SubagentStart: worktree note, other-checkout variant | 2000 | 1235 | every subagent start, worktree sessions launched beside a busy main checkout |
| SubagentStart: worktree note, started-inside variant | 1533 | 1071 | every subagent start in a worktree session |
| SubagentStart: Docker worker note | 1350 | 992 | every subagent start in a containerized worker |
| SubagentStart: builder→test handoff seed (backend/frontend/mobile/infra) | 1380 / 1354 / 1351 / 1378 | 1292 / 1266 / 1263 / 1290 | every builder start (inlined as the route shape), and every project handoff file |
| SubagentStart: handoff-routing boilerplate (header, label rule, later steps, verdict, blocked) | ~1280 | ~785 | every first or cold subagent start with routes |
| SubagentStart: test-hint requirement head | ~920 | ~510 | every builder start with a success route |
| SubagentStart: payload requirement head | ~550 | ~330 | every subagent start, resumes included |
| SubagentStart: route shapes, several routes sharing one protocol | one full shape per route (~1.3K each) | one shape per group of identical routes | every start of an agent with 2+ routes to the same protocol |
| SubagentStart: referenced-skills prose | ~680 | ~265 | every start of an agent with referenced skills |
| SubagentStart: nested-skill note prose | ~460 | ~180 | starts where a skill lives outside the root .claude/skills |
| SubagentStart: loaded-skills prose | ~230 | ~130 | every start of an agent with loaded skills |
| UserPromptExpansion (Step 0): forked-agents notice | ~330 + names | ~260 + names | each /maestro while a fork is behind |
| SessionStart/UserPromptSubmit: post-mortem active-task prefix | ~175 | ~115 | each session start with an active task carrying a Post-Mortem |
| SessionStart/UserPromptSubmit: postmortems.log prefix | ~135 | ~105 | each session start in a project with a postmortems.log |
| PostToolUse TaskCreate: task-check additionalContext | ~160 + detail | ~150 + detail | each TaskCreate that misses a workflow step |

Not changed, on purpose:

- Report seeds (`report-defaults`, backend 2055, test 4449, scribe 3048 chars). Each carries up to nine prior bodies that installers and the global store must keep recognising; a cut there is a separate, riskier change. Left for a follow-up.
- The resumed-run line, channel delivery texts, the report prefix, VERDICT_HANDOFF_NOTE in report-defaults (reviewer and refactor have no report, so the routing block keeps its own verdict note).
- SessionStart session-name and heartbeat output: already one line each.
- The approval guard, secret guard, human-review, question and hand-back gate denials: not cut in this task.

## Seed upgrade

The four builder→test seeds now use a shorter `howToRun` placeholder. The previous bodies are `*_TO_TEST_V4` (`INFRA_TO_TEST_V1`) and are first in `PRIOR_SEEDS`, so a global store row or an untracked project `.claude/handoffs/<builder>/test.md` holding the old text is upgraded to the new one (`refreshSupersededSeeds`, `handoff-sync` adopt + refresh). Checked by hand against the pre-336 `maestro-handoff-defaults.cjs`: a row seeded by it at 1380 chars reads back as the new 1292-char body at version 2.

## Cut denial messages

Every cut message still names what to do instead.

### channel-write-guard: meeting participant writes outside the meeting directory

What to do instead, kept: Propose changes in your round file; never apply them.

Before (314 chars of source):

```ts
`Blocked: a Maestro team meeting is in progress and you are a participant — you may only write files under ` +
      `${meetingDir}/ (the meeting directory). "${target}" is outside it (or reaches outside through a ".." segment ` +
      `or a symlink). Propose changes in your round file; never apply them.`,
```

After (240 chars of source):

```ts
`Blocked: a team meeting is in progress; as a participant you may write only under ${meetingDir}/, and "${target}" is outside ` +
      `it (or reaches out by ".." or a symlink). Propose changes in your round file; never apply them.`,
```

### channel-write-guard: confined reviewer/refactor writes outside its channel scope

What to do instead, kept: Report findings in your final message and delegate edits to the responsible agent.

Before (433 chars of source):

```ts
`Blocked: this agent may only write files under ${where} (this session's handoff channel lanes — ` +
      `write exactly the channel file your injected routes name). ` +
      `"${target}" is outside it (another session's scope, the legacy unscoped layout, or reaching outside ` +
      `through a ".." segment or a symlink). ` +
      `Report findings in your final message instead; delegate edits to the responsible agent.`,
```

After (282 chars of source):

```ts
`Blocked: this agent may write only the channel file its routes name, under ${where}; "${target}" is outside ` +
      `it (another scope, the unscoped layout, "..", or a symlink). Report findings in your final message and ` +
      `delegate edits to the responsible agent.`,
```

### worktree-write-guard: write into another channel scope

What to do instead, kept: Write handoff channel files only under .claude/channels/<scope>/.

Before (301 chars of source):

```ts
`Blocked: "${raw}" is in a channel scope that is not this session's. This session may write handoff ` +
          `channel files only under .claude/channels/${channelScope}/ — another task's lanes, and the legacy ` +
          `unscoped .claude/channels/<receiver>/ layout, are off limits.`,
```

After (148 chars of source):

```ts
`Blocked: "${raw}" is in another channel scope. Write handoff channel files only under ` +
          `.claude/channels/${channelScope}/.`,
```

### worktree-write-guard: write into the main checkout from a worktree session

What to do instead, kept: Write the same relative path under the worktree instead; the list of shared .claude/ folders that stay in main is kept.

Before (460 chars of source):

```ts
`Blocked: this session runs its task in the git worktree ${worktree.path}, and "${raw}" resolves to ${target}, ` +
      `inside the main checkout (${worktree.main_root}), which another session may be using and which a merge ` +
      `would later refuse to overwrite. Write the file at the same relative path under ${worktree.path} instead. ` +
      `Only ${MAIN_CHECKOUT_SHARED_DIRS.map((d) => `.claude/${d}/`).join(", ")} stay in the main checkout.`,
```

After (332 chars of source):

```ts
`Blocked: "${raw}" resolves to ${target}, in the main checkout (${worktree.main_root}); this task works in ` +
      `the git worktree ${worktree.path}. Write the same relative path under ${worktree.path} instead. Only ` +
      `${MAIN_CHECKOUT_SHARED_DIRS.map((d) => `.claude/${d}/`).join(", ")} stay in the main checkout.`,
```
