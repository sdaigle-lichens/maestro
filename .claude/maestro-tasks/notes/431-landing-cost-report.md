# 431: what a landing costs, and whether a landing command or a Haiku helper is worth building

Written 2026-12-29 in a plain session. Replaces a failed draft; none of its verdicts are reused.

**Decision (user, 2026-12-29): build neither for now; this report is kept in case the question comes back.** To re-evaluate, measure new landings with the method in Part 1: the 424 and 427 worker transcripts were deleted with their cleanup after this decision, and the scratch scripts and manager copies under `/tmp/claude-501` are temporary.

## Verdicts

- **Single landing command: the numbers do not decide.** A landing costs $2.61 (424) and $2.98 (427), measured. A command would save an estimated **$0.16 to $0.58** of that under today's approval rules. At a build cost of $6 to $10 (estimated), it pays back after 10 to 63 landings, which is 2 to 10 days at the current rate of 43 merges a week. Money alone does not rule it out. The saving, though, rests on my judgment of which requests would disappear, varies almost fourfold, and leaves out upkeep.
- **Haiku landing helper: don't build.** It would remove only **3 of 21** worker requests in 424 and **5 of 31** in 427, about $0.12 to $0.18 a landing before its own cost (estimated). The main session must start it and read its answer in every stretch between two stops. A command covers the same stretch with one request where the helper needs two.
- **Both: don't build.** Once a command exists, the helper adds a request to each stretch and removes none.

What would settle the command: count, on the next few landings, the requests that did only fixed steps. In 424 and 427 that was 5 and 7 (the low end); the high end needs 10 or 11.

## Part 1. Measured

### Method

- Each API request is counted once per `message.id`. Subagent lines and Code Mode's inner calls are left out of main-session figures.
- Context = input + cache read + cache write of a request.
- Each request is priced by its own model. The main sessions wrote only 1-hour cache, the subagents only 5-minute cache.
- **Landing start** is the request where the worker loads the landing skill or, for a manager, where the worker's done report arrives. **Merge question** is the worker's wait after its merge request or, for a manager, the question put to the user.

| Name | Transcript |
|---|---|
| W424 | `/Users/samuel-d/.cache/maestro/workers/maestro-94acb429/task-424/eb63380c-8333-4a5b-b774-d28fd1262f65.jsonl` |
| W427 | `/Users/samuel-d/.cache/maestro/workers/maestro-94acb429/task-427/e147c11b-2323-4cd7-9be6-a3d1634642e5.jsonl` |
| MA (manager of 424, 427, 432) | `/tmp/claude-501/431/c82c53c2-9968-47fe-a8fb-8a5afdc367fd.jsonl` (the user's copy) |
| MB (manager of 426, 429) | `/tmp/claude-501/431/d07df4be-a31a-4d58-a27d-2836cff35fe5.jsonl` (the user's copy) |

Commands:

- `SUM=1 node /tmp/claude-501/431-redo/tl.cjs <transcript> <from> <to>` gives the figures of any window below; without `SUM=1` it prints the requests one by one. In the same folder, `calc.cjs` prints most windows and the subagents, `verify.cjs` the savings groups, `written.cjs` the files written. These are scratch scripts, not in the repository.
- `node scripts/context-report.mjs <transcript>` (the repository's context report). It has no window or price option, so it only confirms whole-session totals: 77 requests and a final context of 136,304 for W424; 68 and 124,109 for W427.

### Start of landing to merge question

| Landing | Session | Requests (numbers) | Context, start → question | Input | Cache read | Cache write (1 h) | Output | Cost |
|---|---|---|---|---|---|---|---|---|
| 424 | worker, W424 | 18 (57-74) | 111,417 → 133,729 | 42 | 2,178,546 | 26,255 | 9,008 | $0.83 |
| 424 | manager, MA | 28 (108-135) | 150,979 → 102,959 (compacted at 114) | 76 | 2,750,167 | 107,786 | 12,346 | $1.66 |
| 427 | worker, W427 | 28 (38-65) | 82,847 → 122,915 | 72 | 2,821,032 | 43,470 | 13,189 | $1.18 |
| 427 | manager, MA | 36 (172-207) | 77,360 → 138,120 | 96 | 4,038,940 | 61,609 | 17,922 | $1.66 |
| 426 | manager, MB | 30 (56-85) | 160,339 → 99,894 (compacted at 60) | 78 | 2,643,638 | 94,102 | 14,644 | $1.58 |
| 429 | manager, MB | 21 (143-163) | 95,280 → 120,757 | 54 | 2,279,959 | 25,988 | 8,640 | $0.84 |
| 432 | manager, MA | 18 (273-290) | 121,599 → 156,208 | 46 | 2,512,807 | 35,085 | 7,469 | $0.93 |

### Start of landing to the merge

| Landing | Worker | Manager | Total |
|---|---|---|---|
| 424 | 20 requests (57-76), $0.91 | 29 requests (108-136), $1.70 | **49 requests, $2.61** |
| 427 | 30 requests (38-67), $1.23 | 38 requests (172-209), $1.74 | **68 requests, $2.98** |
| 426 | missing | 32 requests (56-87), $1.64 | not known |
| 429 | missing | 23 requests (143-165), $0.91 | not known |
| 432 | missing | 20 requests (273-292), $1.03 | not known |

- Each worker sent one closing message after its window ($0.05 and $0.04). The "21" and "31" requests in the verdicts include it.
- Work unrelated to the landing is inside two windows: about $0.09 in 424's manager (120-122) and $0.30 in 427's (190-195). 426's manager window also holds a red suite, its fix, and notes about another task.
- 424 merged on the host just after its manager's window, most likely by the user pasting the command the manager printed (request 138). The managers ran the merge themselves for 426, 427, 429 and 432.
- Whole task (worker, subagents and the manager's landing window): **$10.0** for 424 and **$6.2** for 427. The landing is 26% and 48% of that.

**Scripts written by the sessions: none** in any of the seven windows (Write and Edit calls, and shell redirections to script files, checked). The workers wrote messages and reports, and edited project files to resolve conflicts and bump the version.

### Steps that cost the most

A normal request costs $0.03 to $0.06, mostly for rereading the conversation from cache.

| Step | Request | Cost | Would a command remove it? |
|---|---|---|---|
| Compaction of 424's manager | MA 114 | $0.41 (24% of its window) | No |
| Compaction of 426's manager | MB 60 | $0.38 (23% of its window) | No |
| Loading merge references, 424 | MA 118 | $0.14 | No, unless the references also shrink |
| Loading merge references, 432 and 426 | MA 280, MB 62 | $0.11, $0.10 | Same |
| Merge references and reports, 427 | MA 174, 175 | $0.09 each | Mostly no: coordination with 428's landing |
| Conflict, version bump and rebuild, 427 | W427 57 | $0.09 | No: judgment |
| Conflict, 424 | W424 71 | $0.08 | No: judgment |

The largest single costs are not the fixed steps. They are compaction, reference files and conflicts.

### 428 and 430, as reported, not measured here

Their manager recorded these in the token-saving `EPIC-decisions.md`. 428's worker transcript is deleted, and no token counts by type exist for either.

| Landing | Context at the scribe's reply | Context at the end | Requests |
|---|---|---|---|
| 428 (reported) | 60,307 | 93,630 | 13 |
| 430 (reported) | 78,207 | 132,501 | 40 |
| 424 (reported, and confirmed here) | 95,773 | 136,304 | 28 |
| 427 (measured here the same way) | 72,410 | 124,109 | 36 |

### Compared with 418

| | 418 (reported) | 424 worker | 427 worker |
|---|---|---|---|
| Context at landing start | about 92,000 | 111,417 | 82,847 |
| Context at the merge question | about 131,000 | 133,729 | 122,915 |
| Growth | about 39,000 | 22,312 | 40,068 |

- **418 was a sandboxed session on the host; 424 and 427 are Docker workers merged by the host.** 418 had to explain 22 sandbox test failures and write scripts for the user. The Docker workers did neither, but they have a merge turn, waits for messages, and a second session (the manager) that also pays.
- **Comparable, roughly:** the growth of the session that did the task, between similar points.
- **Not comparable:** requests, cost, user steps and total tokens. Only the two context figures of 418 are available.
- **No effect of 420 can be shown.** The setup differs, the tasks differ, other tasks merged in between, and 424 and 427 fall on either side of 418's growth.

### Missing figures

| Figure | Reason |
|---|---|
| Worker side of 426, 429, 432 | No worker transcript in the readable cache folder (432's was cleaned up on the user's yes, says its manager) |
| 428 and 430 by token type, and their manager side | 428's worker transcript is deleted, 430's is not in the readable folder, and their manager's transcript was not provided |
| 421, 422, 423, 425 | No transcript in the readable folders |
| 418 by request, type and cost | Only the two context figures in 420's task file |

## Part 2. The steps of a landing

`STATUS` is `maestro-task-status.cjs`, `EPIC` is `maestro-epic.cjs`. "Partly" means that commands exist but a session still has to link them.

| # | Step | Kind | Existing command |
|---|---|---|---|
| 1 | Resolve paths, branch, epic | Fixed | Partly: `EPIC of`, git |
| 2 | Check the task branch | Fixed; uncommitted work on the default branch goes to the user | git |
| 3 | Choose the files and write the commit message | Judgment | None |
| 4 | Refresh the runtime on the host, when the plugin changed | User | `pnpm --dir <worktree> refresh:runtime` |
| 5 | Check the refresh result | Fixed | Partly: the parity test |
| 6 | Check or request the commit approval | Fixed | `EPIC approval-check`, `approval-request` |
| 7 | **Approve the commit** | **User** (or the manager where the project allows it) | `EPIC approval-escalate`, then the question; a hook records the answer |
| 8 | Commit | Fixed once approved | git, behind the landing gate |
| 9 | Done report | Judgment for the text, fixed for sending | `EPIC report` |
| 10 | Rebase (only a task with no worker) | Fixed; a conflict is judgment | `STATUS rebase` |
| 11 | Decide the merge order and give the turn | Judgment for the order, fixed for the rest | `EPIC approve --merge-turn` (Docker), `EPIC merge-turn` (host worker) |
| 12 | Merge the handed commit into the branch | Fixed | `git -C <worktree> merge <sha>`, alone in its call; a host worker also detaches HEAD and runs its advance-branch command |
| 13 | Resolve a conflict | Judgment | None |
| 14 | Bump the version, rebuild generated files | Fixed once the rule is known; which bump is judgment | `just plugin-libs`; no bump command |
| 15 | Full verification | Fixed | `STATUS tested --base <sha>` |
| 16 | Handle a red suite | Judgment, or the user | `EPIC suite-failed` routes it |
| 17 | Run the tests the sandbox skipped, when needed | User | One host line |
| 18 | Preview the merge | Fixed; `CHOOSE` lines go to the user, blockers need judgment | `STATUS merge-plan` |
| 19 | Merge request | Judgment for the text, fixed for sending | `EPIC report`, `approval-request` |
| 20 | **Approve the merge** | **User** (or the manager where allowed) | As step 7 |
| 21 | Tell the worker an answer is recorded | Fixed | `EPIC send` |
| 22 | Set local changes aside, merge, restore, record the landing | Fixed; a refusal or failed restore is judgment | **Already one command** for a Docker worker: `STATUS docker-merge`. Otherwise `STATUS merge` plus the plan's steps |
| 23 | Run a line the sandbox blocks | User | The printed `!` line |
| 24 | Switch the main checkout back (main-checkout runs) | Fixed | `STATUS switch-back` |
| 25 | Relay the result | Fixed | The merge's own output |

Almost every fixed step already has a command. A new one would only join them between two stops, and those stretches are short: 2 to 5 worker requests in 424 and 427. 424's manager said the same when asked about one landing command (MA line 2267): the merge itself "was already one command".

## Part 3. The options

### Prices

From <https://platform.claude.com/docs/en/about-claude/pricing>, read 2026-12-29 (I saw no date on the page), dollars per million tokens:

| Model | Input | Cache write, 5 min | Cache write, 1 h | Cache read | Output |
|---|---|---|---|---|---|
| Opus 5.5 (workers) and 5.6 (managers) | 4 | 5 | 8 | 0.20 | 20 |
| Haiku 5.5, prompt up to 100,000 tokens | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 |
| Haiku 5.5, longer prompts | 0.50 | 0.625 | 1 | 0.05 | 2.50 |

### What a command could remove (estimated)

The cost of each request is measured. Which requests a command removes is my judgment.

| | 424 | 427 |
|---|---|---|
| **Low:** requests that did only fixed work, valued without their cache writes | 5 requests, $0.16 | 7 requests, $0.19 |
| **High:** also requests that mixed fixed work with reading a report or a request, at full cost | 10 requests, $0.58 | 11 requests, $0.44 |
| **Extra if one call could check the approval, then commit or merge** | 5 requests, $0.15 to $0.18 | 5 requests, $0.14 to $0.17 |

- Low, 424: worker 63, 64, 76; manager 123, 124. Low, 427: worker 44, 52, 60, 63; manager 180, 181, 201.
- High, 424: worker 58, 63, 64, 76; manager 109, 111, 118, 123, 124, 130. High, 427: worker 44, 46, 52, 60, 63; manager 173, 180, 181, 185, 201, 205.
- Extra, 424: worker 61, 67, 68; manager 112, 137. Extra, 427: worker 49, 50, 54; manager 186, 208.
- The high end is generous: it assumes that the session no longer reads what those requests brought in, reference files included.
- Some of it is not a command's to claim. W424 64 and 68 and W427 50 were one-off slips. MA 132-134 ($0.09, counted nowhere above) hunted for the approval question's wording, which a clearer command output would fix.

### Comparison, per landing

| | Neither | Command | Helper | Both |
|---|---|---|---|---|
| Main-session requests | 49 and 68 (measured) | 5 to 11 fewer; 10 to 16 with the rule change (est.) | 3 to 5 fewer, worker side only (est.) | As the command, plus one per stretch given to the helper (est.) |
| Main-session tokens reread from cache | 5.3 M and 7.4 M (measured) | 0.5 to 1.2 M fewer; up to 1.8 M with the rule change (est.) | About 0.4 to 0.6 M fewer (est.) | Less saved than the command alone (est.) |
| Cost of the helper itself | none | none | $0.01 to $0.05 (est.) | $0.01 to $0.05 (est.) |
| Net saving | none | $0.16 to $0.58; **$0.31 to $0.76** with the rule change (est.) | $0.07 to $0.17 (est.) | Below the command alone (est.) |
| User steps | Two approvals, plus host lines when needed (measured) | The same (est.) | The same (est.) | The same (est.) |
| Build | none | $6 to $10 of tokens; more with the guard change (est.) | No separate basis. At the same $6 to $10: 35 to 143 landings to pay back (est.) | The sum of both (est.) |
| Upkeep | none | A script, its tests and a second copy of the landing rules; not priced | Agent instructions that must follow the landing skill; not priced | Both |

Assumptions:

- **Build cost** is by analogy with the whole-task cost of 424 ($10.0) and 427 ($6.2), two tasks in the same scripts and guards. It is not a quote for this work, and covers tokens only, not the user's review time.
- **Landing rate:** 228 `Merge task-` commits on `main` since 2026-11-29, 43 of them in the last 7 days (`git log --merges --grep='Merge task-'`). Payback in days assumes this rate continues and that most landings resemble 424 and 427.
- **Payback with the rule change** is 8 to 33 landings, before the cost of changing and reviewing the guard.

### The helper's own cost

- **Start-up:** the first request of the ten subagents in 424 and 427 held 18,941 to 24,780 tokens of instructions and handed context (measured). On Haiku that is about $0.003 per start (estimated).
- **A whole Haiku run:** the four in these tasks cost $0.01, $0.03, $0.03 and $0.38 (measured; the last passed 100,000 tokens of context). I assume a landing stretch is nearer the first.
- **What comes back:** the ten subagents' last messages were 474 to 1,275 characters (measured), so the reply itself is small.
- **Why it saves so little:** the price of Haiku is not the limit. Each stretch costs the main session one request to brief the helper and one to read its answer.

| Worker stretch between two stops | 424 requests | 427 requests | With a helper |
|---|---|---|---|
| Commit approved → report sent | 4 (62-65) | 4 (49-52) | 2 |
| Merge turn → branch merged | 3 (67-69) | 2 (54-55) | 2 |
| Conflict resolved → merge request sent | 2 (72-73) | 5 (60-64) | 2 |
| Merge approved → closing | 2 (75-76) | 2 (66-67) | 2 |
| **Saved** | **3** | **5** | |

On the manager side I found no stretch where a helper saves a request: the purely fixed runs there are one or two requests long.

## Part 4. Safety

What holds today: the user's answer is recorded by a hook for one exact commit, and a gate refuses a worker's `git commit` and `git merge` until that record exists. Two facts matter for the options:

- **The gate does not see a commit made inside a script (measured).** Given `git commit`, the gate's own function `landingStops` reports a commit. Given `node <script>` or `bash <script>`, it reports nothing. The guard also reads script files for misuse of the approval records and the signing key; I did not test what that check does with a landing script.
- **The gate does see a subagent's calls (measured).** It refused calls in five subagent transcripts of 424 and 427, with "no approval record exists for this stop yet".

| | Command, today's rules | Command, with the rule change | Helper | Both |
|---|---|---|---|---|
| Approvals unchanged, for the exact commit | Yes, if commit and merge stay separate, visible calls | Only if the script checks the record for the exact commit right before acting | Yes on the worker side: the gate covers its commit and merge | As its parts |
| Can it approve, skip or answer for the user? | No, if it never calls `approve` or `approval-escalate` | It could **skip**: the gate would not notice a missing check | The question to the user must stay in the main session. A helper in the **manager** session might pass as the manager and run `approve`: not tested | As its parts |
| Red suite, conflict, unexpected file | Must stop with an error and hand back | The same | Must hand back; this depends on a model following instructions | As its parts |
| Guard loosened? | No | Not in its text, but in effect, unless the gate learns to recognize the script | No for a worker-side helper | As its parts |
| **Guard change to count as a cost** | None | **Yes:** the gate must recognize the landing script, or the script must check the record itself, with a cold review and tests. The "separate calls" rule changes too | **For a manager-side helper:** refuse `approve` and `approval-escalate` from a subagent, unless a test shows that already happens | Both |

**Neither** changes nothing: the approvals, the gate and the hand-back of problems stay as they are.

## What this report does not establish

- The real saving of a command: nothing was built or tried.
- Whether 424 and 427 are typical. Both changed the plugin or its guards, and both hit a conflict. The managers' shares for 429 and 432 ($0.91 and $1.03) were much smaller than theirs, so an average landing may cost, and save, less.
- The price of upkeep and of a guard change.
