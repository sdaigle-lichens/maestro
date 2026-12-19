# Manager review — task 372, round 1 (direction brief)

## Goal
Make the refresh hand-off cost less: one-line template pointer, full instruction only in land-the-task step 5, the manager combines waiting refresh requests into one `!` line, and briefs are recommended to stay about 2 KB.

## Deviations
None from the ticket. To keep the manager SKILL.md word count from going up (12681 → 12669), sentences in its merge section were tightened. One repeat of "never ask a worker to rebase" was dropped; the rule is still stated in the conflicts paragraph and in merge-turn step 2.

## Decisions
- Template: the refresh part of the containerized-worker bullet is now one line (never run it in the container; land-the-task step 5 says how). The rest of the bullet (node_modules, worker_image, Docker) is unchanged.
- land-the-task step 5 keeps: the exact `pnpm --dir <WT> refresh:runtime` on the host via `!`, never plain, one reason clause, relay through the manager, wait for the reply, then parity and affected tests.
- Manager skill: a combined `&&` line in merge-plan order, never the main checkout, no waiting for siblings, a reply and parity re-run for each worker.
- 2 KB is a recommendation for the direction brief and the human-review file. Nothing enforces it.
- worker-runtime.ts is unchanged. plugin.json is 0.16.132.

## Touches
plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/.claude-plugin/plugin.json. Rendered .claude/skills/maestro/SKILL.md waits for the host refresh.

## Sibling impact
Per the ticket, this merges after A and re-applies its manager SKILL.md edits on top of A's rewording. launch-failed-355 also caps the manager SKILL.md's character length, and this change is only about 7 characters under that cap, so a sibling that adds text there will hit it.

## Questions
None.

Commit: none yet (uncommitted). Run: typecheck, check, 52 affected test files. 3 of them fail only because the rendered file is out of date until the host refresh:runtime. Full verification left to the landing.

## Commit request (stop: commit)

The proposed commit, on task-372 over base 8bd30a42. It stages these 9 paths: the 4 plugin files (template, land-the-task, maestro-manager SKILL.md, plugin.json), apps/maestro/test/core/containerized-merge-wording-189.test.ts, .claude/skills/{maestro-architecture/SKILL.md, task-queue/SKILL.md, task-queue/sub-concepts/epics.md}, and scribe-output/maestro-architecture.ast.json.

Verified on the working tree: typecheck clean, just check clean, and 117/117 on the affected pin files. 4 tests (parity, refresh-runtime-script, orchestrator-template-commands x2) fail only because the rendered .claude/skills/maestro/SKILL.md is stale. Per the manager's note, the host refresh is asked for once, after the merge turn re-applies these edits on 370. Full verification left to the landing (the `tested` run).

This needs the user's answer: it changes skills (plugin and .claude/skills).

Message:
```
docs(maestro): cheaper refresh hand-off and ~2 KB brief guidance (task 372)

- Template: the containerized refresh instruction is now one line pointing to
  land-the-task step 5. The template also recommends about 2 KB for the direction
  brief and the human-review brief (not enforced).
- land-the-task step 5 keeps the full, shorter instruction: pnpm --dir <WT>
  refresh:runtime run on the host, never plain, then the parity and affected tests.
- maestro-manager: one combined && refresh request in merge-plan order when
  several workers wait, never the main checkout; word count 12681 -> 12669.
- Pins in containerized-merge-wording-189.test.ts; dev skill docs updated.
- plugin.json 0.16.131 -> 0.16.132 (re-bumped after main at the merge turn).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge-turn commit request (stop: commit, commit 557685a305b8ba74cdcb67fd21d31f42ff8d5fb2)

This is the commit approved above (r184), now on task-372. In this merge turn I merge 0ff3bc0a. On conflict (expected in maestro-manager SKILL.md and plugin.json), I re-apply this task's manager edits on 370's wording, keep the word count at or below base and stay under the launch-failed-355 cap, and re-bump plugin.json to the next patch after main's. Then the host refresh, parity and affected tests, and the tested run. Full verification left to the landing (the tested run).

## Merge-turn fix commit (stop: commit, HEAD 29225ce2)

Merged 0ff3bc0a cleanly as 29225ce2. Uncommitted fixes: maestro-manager SKILL.md trimmed (it was 1 char over the 355 cap after the merge; now 79533 chars, 12647 words, every 372 rule intact); plugin.json 0.16.133; the host refresh output (.claude/skills/maestro/SKILL.md rendered, .claude/maestro.json runtimeVersion 0.16.131 -> 0.16.133 only).
Run on the working tree after the host refresh: 8 affected files (parity, refresh-runtime-script, orchestrator-template-commands, launch-failed-355, containerized-merge-wording-189, epic-wording-201, merge-turn-297, worker-runtime) 214/214; typecheck clean. Full verification left to the landing (tested --base 0ff3bc0a next).
Note: the branch changes host-run files (.claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer.

Message:
```
chore(maestro): merge-turn fixes for task 372 after 370

- maestro-manager SKILL.md: trimmed two sentences to stay under the
  launch-failed-355 character cap after merging 370 (79533 chars, 12647 words).
  No rule removed.
- plugin.json 0.16.132 -> 0.16.133 (next patch after main).
- Host refresh:runtime: rendered .claude/skills/maestro/SKILL.md and the
  maestro.json runtimeVersion stamp.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge request (stop: merge, commit 215dabba)

task-372 at 215dabba26ac (contains 0ff3bc0a). Full verification: `pnpm verify` via `tested --base 0ff3bc0a`, VERIFY PASSED, recorded GREEN on 215dabba. Full verification green on it. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T160114.log.
Plan: the host runs the docker-merge exclusion for this task (merge-plan prints the step), a --no-ff merge of task-372 into the default branch. It changes host-run files (.claude/skills/**, .claude/maestro.json runtimeVersion), so it needs the user's recorded answer (host-run-change).
