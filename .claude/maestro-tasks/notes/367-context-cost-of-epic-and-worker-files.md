# 367: What epic and worker files cost in context

Measurement note. No code change, no version bump, nothing under `plugins/`. Written 2026-12-19.

## Method

- **Measured**: `wc -c` or a byte sum (`cat | wc -c`) on real files; counts with `ls | wc -l`. Figures for the token-saving epic are read from the main checkout's `.claude/epics/token-saving/` (read only).
- **Tokens** = bytes / 4 (the rule of thumb asked for; not a tokenizer count).
- **Estimated**: reader, frequency and "when read" come from code and skill text, not from transcripts. Session logs are wiped at SessionEnd; the only real log is the kept copy under `notes/350-session-7e7de7ee/`.
- **Sources read**: `plugins/maestro/scripts/maestro-epic.cjs` and `lib/maestro-epic.cjs` (state, inbox, reports, post-mortem readers), `maestro-task-status.cjs`, `maestro-inject-agent-context.js` (SubagentStart; it reads channel lanes and scribe gap reports, not EPIC.md or state.json), `plugins/maestro/skills/maestro-manager/SKILL.md` and `references/`, `apps/maestro/src/core/worker-runtime.ts` (`refreshRuntimeWords`), and the `task-queue` and `maestro-architecture` skill notes. `references/post-mortem-review.md` is the manager's review reader for `post-mortem.json`.
- **Size check**: the brief said token-saving's EPIC.md is about 12.7 KB. Measured now: 14,798 B (file changed today). post-mortem.json: 34,502 B, as stated.

Tokens of a file = its bytes / 4. "In context" means a model reads it; code that parses a file on a hook call costs no tokens.

## 1. File kinds: size, reader, when, how often

| File kind | Size | Reader in model context | When read | How often | Basis |
| --- | --- | --- | --- | --- | --- |
| `EPIC.md` (token-saving) | 14,798 B, about 3,700 tok | Manager. Its skill says to read it on open or resume and to check decisions before answers and reviews | Manager open or resume; each question or review | A few times per session (estimated) | Size measured. Reader: `SKILL.md` opening steps and "Answer from what you have" (estimated from text). No hook or SubagentStart reads it. |
| `post-mortem.json` (token-saving) | 34,502 B, about 8,600 tok. 50 items, 690 B each on average (measured) | Nobody by default. The manager reads it only when the user asks for a review (`references/post-mortem-review.md`) | On user request only | Rare (estimated) | Size and item count measured. Writers: `post-mortem-add` (worker and manager). |
| `state.json` (token-saving) | 170,195 B, about 42,500 tok if read whole. `log` is 125,640 B (74%, 404 entries); `workers` 9,805 B; `tested` 6,640 B | Not read whole by a model. The manager sees `show` and `ready` summaries (estimated) | Every epic hook call (approval guard, human-review gate, worker-question gate) parses it, in code | Per tool call in an epic worker (estimated) | Sizes measured per key. Readers: `readEpicState`, `reviewHistory` (counts redirect verdicts from `log`, which caps a ticket at one redirect). |
| Task files (`maestro-tasks/*.md`, not reviews) | 335 files, 1,874,661 B; average 5,600 B, about 1,400 tok | The worker's orchestrator (its own task file, once per run). The manager, when it checks a brief against the ticket | Once per worker run; once per review round | Estimated from the workflow | Sizes measured. Reader: `task-queue` and `maestro-manager` text (estimated). |
| Review briefs (`*.review*.md`) | 224 files, 792,348 B; average 3,537 B, about 885 tok. The four largest measured are 10.6 to 12.4 KB (human-review files with `## Verified`) | The manager (direction review). The user, at a human review stop | One per review round | Estimated: rounds per task follow redirects | Sizes measured. The manager brief is meant to be short (`SKILL.md` text). |
| Epic inbox (token-saving `inbox/`) | 203 files, 266,834 B; average 1,314 B, about 330 tok | The manager, through `reports` (prints each body up to 30 lines and 1,500 characters, the cap in `epics.ts`) and `show` (lists) | Each unacknowledged entry, once | Per resume (estimated) | Counts and sizes measured. Cap read from the `task-queue` notes and `epics.ts` constants. At most about 375 tok per entry read. |
| Channel messages (`.claude/channels/`, main checkout, all epics) | 746 files, 2,431,678 B; average 3,260 B, about 815 tok | The receiving subagent. SubagentStart inlines the payload up to the 8,500-character budget and spills the rest to `.context/`, named by path | Once per route delivery; retired after reading | Per hand-off (estimated) | Sizes measured. Budget from `maestro-architecture` (`hooks.md`, starting-context budget). |
| `notes/` (`maestro-tasks/notes/`) | 140 files, 424,920 B; average 3,035 B | The manager or user, only when an inbox entry names the file (for example the refresh questions) | When an entry points to it | Rare (estimated) | Sizes measured. The four refresh requests are 650 to 1,131 B each. |
| Epic boundary files (`token-saving/boundary/end-1/`) | About 80 KB on disk (`du`, measured); exact bytes not measured | The user, as backlog triage | Once per boundary | Once per epic (estimated) | `du` measured. Writer: `maestro-manager` boundary step. |
| Kept session copy `notes/350-session-7e7de7ee/` (`log.jsonl`, `session.json`) | `log.jsonl` 258,549 B, 861 lines, about 64,600 tok; `session.json` 1,599 B | Not read whole. The post-mortem skill's script `maestro-post-mortem.js` builds its input; digest size not measured | Once per post-mortem | Rare (estimated) | Sizes measured. Digest size not measured. |

## 2. The refresh hand-off for a Docker worker

- **The instruction**: `refreshRuntimeWords` in `worker-runtime.ts` builds the worker's commit-stop text, about 805 characters (about 200 tok, measured by counting the wording).
- **Artifacts each hand-off leaves**: a request note (650 to 1,131 B, measured), an inbox question or report (1 to 2.5 KB, measured on the refresh-named entries), and one `!` turn for the user.
- **Post-mortem items**: all nine ids (p001, p005, p006, p011, p014, p015, p028, p033, p041) are in **token-saving's** `post-mortem.json`, not another epic's. Eight carry the topic "host refresh:runtime hand-off"; p041 carries "refresh:runtime handed to user". Ten items in that file match "refresh" (4,057 B, measured).
- **Repeats**: task 333 needed two host refreshes (p001, p005); task 348 needed two more asks (p033, with 343 once). Each repeat wrote a new note.
- **The decision it rests on**: token-saving `EPIC.md` line 32 cites the 2026-12-06 decision that the container keeps `.claude/scripts` read-only. The 2026-12-06 entries in `manager-worker-messaging/EPIC.md` (lines 119 and 120) record that the protections stay. The hand-off itself **stays**, per that decision. Nothing below removes it or makes those scripts writable.

## 3. Proposals for epic and worker files

| ID | Proposal | Estimated saving | Risk |
| --- | --- | --- | --- |
| P1 | **Move finished decisions out of EPIC.md.** Each finished task's decision lines go to `EPIC-decisions.md`. EPIC.md keeps the goal, open decisions and the merge-plan table, plus one pointer line per moved decision. | 6 to 9 KB of EPIC.md (estimated: the 2026-12-18 lines are most of the file), about 1,500 to 2,200 tok per manager open or resume. | Low to medium. A manager that reads only EPIC.md may re-decide a settled point. The pointer lines reduce this. |
| P2 | **Post-mortem digest.** A list mode prints one line per unreviewed item (id, topic, status, 100 characters of description). `show <id>` gives the full item. Decided items move to `post-mortem-archive.json` at the epic end boundary. | A full review of 50 items is about 8,600 tok (measured bytes / 4). The digest is about 1,500 tok (estimated), so about 80% less on the review path. | Low. The digest drops evidence the reviewer may want, but the full item stays one command away. |
| P3 | **Cap the review brief at about 2 KB.** The template keeps Goal, Deviations, Decisions, Touches, Sibling impact and Questions, with no repeated ticket text. | Average 3.5 KB to about 2 KB (estimated), about 370 tok per round, about 84k tok across the 224 briefs on disk. | Medium. The manager may lack context for a direction call. Detail stays in the task file. |
| P4 | **Compact state.json at the epic end boundary.** Log entries older than the last merge move to `state-log-archive.jsonl` (git-ignored). Entries that the guards read stay: verdicts, `needs_reply`, `tested`, `workers`, `merge_turn`. | state.json from 170 KB to about 50 KB (estimated; `log` is 125,640 B, measured). Context saving near zero, since no model reads it whole. The gain is in stamps, container copies and hook parse time (estimated). | Medium to high. `reviewHistory` counts redirects from the log, so dropping entries could reset the one-redirect cap. Needs its own task with tests. |
| P5 | **Archive acknowledged inbox entries** at the end boundary (`inbox/archive/`). | Small. No tokens today, since `reports` and `show` skip acknowledged entries. Saves directory scans (203 files in token-saving). | Low. |

Refresh hand-off (the hand-off stays):

| ID | Proposal | Estimated saving | Risk |
| --- | --- | --- | --- |
| R1 | **One refresh per merge chain.** The manager collects the worktrees of one chain (merge-plan order) and asks the user once: `! pnpm --dir <abs wt A> refresh:runtime && pnpm --dir <abs wt B> refresh:runtime`, before the first worker in the chain reaches its commit stop. Each worktree keeps its own absolute `--dir`, so the main checkout is never refreshed. | Each avoided round saves one note (650 to 1,131 B), one question (1 to 2.5 KB) and a user turn: about 1,000 to 2,000 tok (estimated). Token-saving shows ten refresh items and at least two repeat asks (333, 348). | Medium. A sibling's refresh run before its own merge can rebuild stale generated files. Mitigation: run in merge-plan order and keep the per-worktree parity test. |
| R2 | **Shorter request text.** Cut the ~805-character instruction in `refreshRuntimeWords` to three lines: the exact command, one clause of reason, and "reply when it has run". Keep "never plain `pnpm refresh:runtime`" and the absolute `--dir`. | About 450 characters per instruction (about 110 tok, estimated), plus fewer clarifying questions (q003 is 1,313 B and q016 is 2,519 B, measured). | Low to medium. The wording shapes worker behaviour, so it needs a patch bump, a parity test and a plugin rebuild. Shorter text alone does not stop repeat asks; R1 does. |

## 4. Question for the user

Which fixes should I queue as tasks: P1, P2, P3, P4, P5, R1 or R2? P4 needs its own task with tests, and R2 changes plugin wording, so it bumps a patch version. Name the letters.
