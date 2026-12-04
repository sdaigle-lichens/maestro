# Task 223 manager review brief (round 1)

## Goal
Two symptoms of one family. (1) In a Docker worker with a worktree, a subagent's channel payload was not delivered and the orchestrator's fallback file kept being reported missing. (2) A channel-only agent (reviewer, refactor) in Code Mode could not run read-only checks because the channel write guard refused REPL snippets by word match.

## Deviations
- No live Docker access, as the user directed: the live check is a fixture labelled NOT captured live in the notes file (.claude/maestro-tasks/notes/223-docker-worker-channel-payload.md in the worktree), with exact host steps for a live check.
- Whether the 197 allow rule was loaded in the 219 container session cannot be established from the logs; the notes label it unverified.

## Decisions
- Cause (219): the permission classifier denied the agents' write into the main checkout lane, not a Maestro hook. The orchestrator's fallback file is unstamped, so nothing counted it as delivered: handoff-issues kept printing NO PAYLOAD and the post-mortem kept missing_payload.
- Fix 1: keep the task 104 fallback and make it count. New fallbackDeliveries and payloadDeliveredAfter in resume-delivery.ts; handoff-issues, resume-target and post-mortem treat an unstamped file written after the stop as delivered. Nothing delivered still reports. The worktree note now says to do the fallback quietly, and names a Docker worker. Worktree lanes stay absolute main-checkout paths (task 163).
- Fix 2: new confinedReplRefusal in repl-code.ts, used by channel-write-guard.ts. A confined agent can run literal read-only checks and tools.Write its own channel file; everything else that writes or runs a process stays refused. A meeting participant keeps the strict check.
- reviewer.md: a reviewer that could not run required checks ends HANDOFF: blocked, never success.
- Plugin 0.16.8, libs regenerated.

## Touches
apps/maestro/src/core: repl-code.ts, channel-write-guard.ts, resume-delivery.ts, plugin-entries/maestro-session.ts. plugins/maestro: scripts maestro-task-status.cjs, maestro-resume-target.cjs, maestro-post-mortem.js, agents/reviewer.md, templates/maestro/SKILL.md, plugin.json, generated lib bundles. Concept skill maestro-architecture channels.md.

## Sibling impact
Overlaps tasks 218, 220 and 222 on the plugin version and generated libs. Merge order 218, 222, then this one; whoever merges second rebases, rebuilds libs and takes the next patch version.

## Questions
None. Tests are not written yet; the test step adds them, and updates one existing case that fails by intended change. pnpm refresh:runtime is still owed from the host.

## Proposed commit (round: landing)
Message: fix(channels): quiet fallback delivery for Docker workers; confined agents run read-only checks in Code Mode (task 223)

Body: the cause of the missing channel payloads (the permission classifier denied the main-checkout write; the orchestrator's unstamped fallback file was never counted as delivered) is in notes/223-docker-worker-channel-payload.md, labelled NOT captured live. An unstamped lane file written after the agent's stop now counts as delivered (missing_payload still fires when nothing was). A channel-only agent gets a default-deny Code Mode guard: literal read-only checks and its own channel Write only; 13 read-only commands are accepted known over-refusals. The reviewer ends blocked when a required check could not run. Plugin 0.16.8, libs and mirrors regenerated; concept skill maestro-architecture 1.64.

Files: the 22 tracked changes plus the 13 new test and notes files shown by git status in the worktree (including scribe-output/maestro-architecture.ast.json, the regenerated graph).

Verified: test/core 5250 passed, 0 failed; just verify exit 0 on the uncommitted tree (HEAD d540ea7).

## Proposed merge
Merge task-223 (055c8744a1ca5f1ae776f9fd10460f129441403d) into main with --no-ff on the host. Verified: just verify exit 0 on the commit tree. Merge order: 218, then 222, then this task; whoever merges second rebases, rebuilds libs and takes the next patch version (plugin is at 0.16.8). The host merge may flag the ignored path packages/typescript-config/node_modules/ (exists only in the worktree): delete it or pass --accept-ignored. Owed afterwards: the live Docker check from the host.

## Proposed commit (round 2, after main moved)
Message: merge main (cb38b1e) into task-223; plugin 0.16.9; maestro-architecture 1.66 (task 223)
Body: main moved (task 226 merged, plugin 0.16.8 taken, maestro-architecture 1.65). Conflicts only in .claude/skills/maestro-architecture/SKILL.md (took main's, restamped 1.66 on top of my channels.md changes) and scribe-output/maestro-architecture.ast.json (took main's, regenerated with extract and apply). Plugin bumped to 0.16.9, libs rebuilt, mirrors refreshed by the user. Verified: parity test 44 passed; just verify exit 0 (274 files, 5573 passed, 14 expected fail, 6 skipped).

## Proposed merge (round 2)
Merge task-223 (a9fc1556d2beb3d802d71d534305493a9fe36a5e, already contains main cb38b1e) into main with --no-ff on the host. Verified: just verify exit 0, parity 44 passed. Plugin 0.16.9. The host merge may flag packages/typescript-config/node_modules/ (worktree-only ignored path): delete it or pass --accept-ignored.
