# Report r327: 405-a-read-only-script-reports-what-filled-a-claude-session-s-context-from-its-transcript-as-sizes-and-names-only.md

- Task: 405-a-read-only-script-reports-what-filled-a-claude-session-s-context-from-its-transcript-as-sizes-and-names-only.md
- Written: 2026-12-26T03:33:16.409Z
- From session: token-saving-405

# 405 done report

Outcome: a new read-only developer script, scripts/context-report.mjs, run as `just context-report <transcript.jsonl>...`. For each transcript it reports the starting size, growth by group (skills, commands, file reads, tool results, hook/system text, agent results, user messages, model output), an explicit unattributed amount, the peak and final size, the request count and any compactions. Given several paths it adds a comparison by group. It prints sizes and names only, reads its input as a stream, and writes no file. Not part of the plugin, so no version bump.

Commit: f2313b873982f678f97d6204ceec5db9561c8d12 on task-405 (the user's recorded answer approved the commit stop at 6ea94f4f).
Checks run on that code (the working tree just before the commit, the same content): apps/maestro/test/core/context-report-script.test.ts 71/71 pass; eslint --max-warnings 0 exit 0 on the script and the test; prettier --check clean; maestro typecheck exit 0. Full verification left to the landing.

Tried on real transcripts: yes. The worker ran it read-only on its own main and subagent transcripts, with nothing copied into the repo, and confirmed the Code Mode assumption there. The tests use synthetic fixtures only.

Commands for the user, run on the host from /Users/samuel-d/Documents/gits/maestro once the task is merged:
  ! ls -t ~/.claude/projects/-Users-samuel-d-Documents-gits-maestro/*.jsonl | head -3
  ! just context-report ~/.claude/projects/-Users-samuel-d-Documents-gits-maestro/<manager-session-id>.jsonl
  ! ls -t ~/.cache/maestro/workers/*/*/*.jsonl | head -3
  ! just context-report ~/.cache/maestro/workers/maestro-<hash8>/<worker-name>/<session-id>.jsonl
Pass both paths to one `just context-report` call to get the side-by-side comparison.

Findings / limits (manager direction m054, both stated in the script header):
- Split estimates: when several items arrive between two requests, each is credited at most twice its size estimate. The rest goes to unattributed, and split figures are marked ~ as estimates.
- A background agent's completion notification is counted under user/meta messages, not under the agent's name, so the agent group is not complete. Only a direct Agent/Task result is credited by name.

Rounds: @test round 1 found one defect: .js and .cjs files under scripts/ were not labelled as the project's own scripts. @backend fixed it in round 2 with a one-line change to the OWN_SCRIPT pattern, plus the header direction. @test round 2 and @reviewer passed.

Post-mortem: nothing recorded. Friction: the reviewer's guard refused `just lint-file` as not read-only, so the reviewer ran the equivalent eslint call. That rule may be worth a look.
Suggested ticket changes: none.

The commit touches .claude/rules/use-just-commands.md (one line listing the recipe), a host-run path at merge.
Note: the commit printed "Unable to create .git/packed-refs.lock: Read-only file system" from the container. The commit itself landed: refs/heads/task-405 = f2313b87.
