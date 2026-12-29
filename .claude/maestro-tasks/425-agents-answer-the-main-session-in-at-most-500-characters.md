# Agents answer the main session in at most 500 characters

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Goal: a workflow agent's final reply to the main Maestro session is a few plain lines, at most 500 characters and about 200 on a clean run, and the run stays as autonomous as today. In task 423 these replies were 5,925 to 12,168 characters. This is code (the default report formats, the session log hook, the desktop app's session log, tests, regenerated plugin libs, a plugin patch bump) plus text in agent files, project report files and skill docs.

**1. One short reply format replaces the JSON report** for backend, frontend, mobile, infra, test, scribe, reviewer, refactor and this project's cold reviewer:

```
verdict: SUCCESS | FAIL
result: <one line>
checks: <each command and its result, and the commit or tree they ran on>
not run or failed: <check and reason, or "none">
doubts: <what could change a decision: deviation, assumption, untested criterion, known gap, reviewer warning; or "none">
more: <handoff file path, only when something important did not fit>
SKILL_GAPS_HANDLED: <files, scribe only, when it applies>
HANDOFF: <label>
```

The scribe has no verdict line; the reviewer keeps BLOCKED. No JSON, no list of files read or changed, no copy of what the handoff file, the task file or the diff holds. The limit holds on resumed runs too, and the format says so. "full suite: left to the landing" is not listed as a check that was not run.

**2. Three cases may exceed 500 characters:** a refused write of a handoff file (the reply then carries the payload, as today); a `blocked` or unrouted `partial` ending, which says exactly what the user must do or what change is left; and failures, skipped checks, doubts or findings that have no handoff file to go to (a review or audit whose findings are the end result). A fact is never dropped to fit. Length is a target: no hook refuses or resends a long reply.

**3. No new report file.** Details stay in the handoff files agents already write. Report fields that a later agent needs and that a handoff shape already has (acceptance coverage, test origin, skipped hints, commands run, known gaps) are asked for there only. Each issue the refactor agent hands over names its severity, its fix and the command that verifies it. Every other sentence in the agent files that asks for the old report changes too: the skill triage field, command output in the report, the reviewer's requirements field on a BLOCKED verdict (now the `not run or failed` line), and the test agent's proofs and three defect class values (now in its handoff file). Fields nobody reads are dropped: what each test would not catch, files reviewed, the scribe's counts and per-file lines. The behaviour rules inside today's formats (what counts as a FAIL, planning tests from the criteria before the hints, hints never adding a framework, running the project's own static check, the skill-gap note, the scribe's choice of label, verdict and HANDOFF agreeing) stay, in as few words as possible.

**4. Main session.** It writes its review file and done report from the replies. It opens a handoff file only when a reply has a `more:` line and that detail is needed; a delivered file is then under the scope's `.consumed/` folder. This amends the orchestrator's existing sentence on when it reads a handoff file, rather than adding a rule beside it; the text does not grow.

**5. Loaded skills in the desktop app.** The app shows each agent's loaded skills from the JSON report. The stop hook records them in the log entry instead, from the skills the run really loaded in its own transcript: Skill calls, reads of an offered SKILL.md, and reads inside a Code Mode snippet (confined agents and nested skills load that way). An unreadable or not yet complete transcript is logged as unknown, never as an empty list. The app shows that field, falls back to the old JSON for old logs, and lists offered skills that were not loaded. Reasons for skipping a skill are no longer collected.

**6. Shared style line.** The text every workflow agent gets on its first run states the 500-character limit for a subagent's final reply only, so a project's own agents without a report format follow it too. The main session shares this text for its prompts and epic reports, which the limit must not bind. It stays within its 400 characters and "Required formats win" stays.

**7. Existing installs.** Superseded default formats are kept word for word in the list of prior versions, so unedited project copies update on their own; edited copies are left alone.

Out of scope: the plan reviewer (its findings are shown to the user), meeting and owner runs, the size of the handoff files, the manager's messages.

## Acceptance criteria

- [ ] Every default report format, and the reviewer, refactor and cold reviewer agent files, ask for the short reply; a test fails if one asks for a JSON report or the skill triage field, or omits the 500-character limit.
- [ ] Tests pass a filled example reply of each agent type, each at most 500 characters, through the real hand-back check, route check and gap-line reader: verdict, label and gap files are read correctly, including FAIL with `HANDOFF: success` being refused.
- [ ] The three exceptions are stated in the format; the denied-write rule is unchanged.
- [ ] Each behaviour rule named in part 3 is still in a format or agent file.
- [ ] Tests show the stop hook logs the skills a run loaded through each of the three ways, on a resumed run too, and unknown for an unreadable transcript, and the app shows them for new logs and still reads old logs.
- [ ] Unedited copies of the previous default formats are recognised and updated; edited ones are untouched.
- [ ] The style line states the limit in at most 400 characters, and its two copies match.
- [ ] The orchestrator text does not grow, and no size limit is raised.
- [ ] Plugin libs are regenerated, the plugin version has a patch bump, and the full verification is green at the landing.
- [ ] The done report gives the size of each report format before and after, lists every removed instruction with where it still lives or why it is safe to drop, and names the open check: reply sizes in the next task that runs with this version, against 423's.

## Touched surfaces

- apps/maestro/src/core/report-defaults.ts, writing-style.ts, plugin-entries (regenerated libs)
- apps/maestro/src/renderer/src/utils/session-log.ts and the session log cards, detail and view
- plugins/maestro/scripts/maestro-subagent-log.js
- plugins/maestro/agents/*.md, .claude/agents/{test,scribe,reviewer--cold-review}.md, .claude/reports/*.md
- the orchestrator template and .claude/skills/maestro/SKILL.md, runtime routing text
- .claude/skills/maestro-architecture docs
- plugins/maestro/.claude-plugin/plugin.json (version)
- tests that pin the formats
- Related: 424 shares no file.

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q096 (2026-12-28T16:14:35.686Z)

Question:

> # 425: host runtime refresh needed before the commit stop
>
> Blocked: land-the-task step 5. The plugin changes are final (plugin 0.16.176, libs regenerated). A container may not run the refresh, so the host must.
>
> Please relay to the user, to run on the host:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-425 refresh:runtime
>
> It rewrites the worktree's .claude/scripts mirrors, rendered orchestrator SKILL.md and settings hook entries (an earlier in-container attempt failed half-way with EBUSY on .claude/settings.local.json; that file is unchanged).
>
> After the reply that it ran: I re-run the parity test and the affected tests, then file the commit approval request. The commit touches agents, skills and rules, so it needs the user's recorded answer.
> If unanswered: I wait; nothing is committed.

Answer:

> The user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-425 refresh:runtime` on the host and says it is done. Check the resulting tree yourself, rerun the parity test and the affected tests, then file the commit approval request with their results.
