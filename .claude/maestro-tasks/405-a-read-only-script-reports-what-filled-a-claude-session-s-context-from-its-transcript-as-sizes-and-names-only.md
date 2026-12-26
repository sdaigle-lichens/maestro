# A read-only script reports what filled a Claude session's context, from its transcript, as sizes and names only

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

We know how full a session's context gets, but not what filled it. Build a developer script for this repository (code with tests and a `just` recipe, not part of the published plugin, so no version bump and no generated libs) that reads one or more Claude Code session transcripts given by path and prints where the context went. It is a measurement tool: it writes no file, registers no hook and stores no history. Whether automatic recording is worth building is decided by the user after seeing its output.

For each transcript it prints:
- the starting size: the context size at the first real request, labelled as the start, with what the transcript does not let it separate (system prompt, tool lists, skill lists) stated as such and never guessed;
- the growth after that, grouped by what caused it: skill loads by skill name, commands by a short safe label, file reads by path, other tool results by tool name, hook-injected or system text, agent results by agent name, user messages, and the model's own output;
- an explicit `unattributed` amount, so the groups plus unattributed add up to the measured growth;
- the peak and final size, the number of requests, and any compaction.

Given several transcripts, it also prints them side by side by group, so a session before a trim can be compared with one after it.

Rules for the attribution:
- Measured growth is the difference in context size between consecutive real requests of the main conversation. The context size of a request is its input, cache read and cache creation tokens together. Skip `<synthetic>` lines, and count several transcript lines of one request once.
- When several results arrive between two requests, split the measured growth by their estimated size, and mark split figures as estimates.
- In Code Mode a worker's calls go through an outer `REPL` tool. Credit the outer call's result, and list the inner calls as names only, since an inner result may never have entered the context. This is assumed, unverified: check it against a real transcript if you can read one.
- A drop in size is a compaction or a clear: report it and restart the running total, never a negative growth.
- Subagent traffic is excluded from the main conversation's figures. If the transcript holds it, report it separately.

Privacy: the output holds sizes and names only, never message text, tool output, file content or full command text. A command's label is its program name and, for this project's own scripts, the script name and subcommand. The transcript is untrusted input: every printed name is one bounded line with control characters removed, a malformed line is skipped and counted, and reading is streamed, since transcripts reach many megabytes.

What a real transcript holds has not been inspected for this task. Establish the format from the project's existing transcript parsers and, if your environment lets you read it, your own session's transcript. Never copy a real transcript, or text from one, into the repository: test fixtures are synthetic. The sandbox stops a session on the host from reading transcripts, so the user runs the script there with `!`; the script's header says where host transcripts and Docker workers' transcripts are found.

## Acceptance criteria

- [ ] For a transcript path the script prints the starting size, growth by group, unattributed amount, peak and final size, request count and compactions; a test checks that the groups plus unattributed equal the measured growth
- [ ] With two or more paths it also prints a comparison by group
- [ ] Tests on synthetic fixtures cover: synthetic lines, several lines of one request, parallel tool results, a Code Mode outer call with inner calls, a compaction, subagent traffic, a malformed line, and an empty or missing file (a clear message and a non-zero exit)
- [ ] A test plants distinctive text in messages, tool output, file content and command arguments and checks that none of it is printed
- [ ] The script writes no file and uses no network; it never loads a whole transcript into memory at once
- [ ] A `just` recipe runs it, and its header explains the method, its limits and where to find transcripts
- [ ] The done report gives the exact `!` commands for the user to run it on one manager and one worker session, and says whether it was tried on a real transcript or only on fixtures

## Touched surfaces

- scripts/context-report.mjs (new; this task owns it)
- apps/maestro/test/core/ (a new test file for the script)
- justfile (a new recipe)
- parallel OK with the two other context tasks of this batch: no shared files, no version bump, any merge order

## Blocked by

- `401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md`
- `402-the-rebase-command-checks-uncommitted-changes-first-and-never-suggests-erasing-them.md`
- `406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md`
