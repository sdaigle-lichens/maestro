# Developer skills: handle the 19 waiting skill-gap reports

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Documentation only: this repo's own developer skills, in the root skills folder and in the app's. No source code, no published plugin file, no version bump. If a report turns out to describe a bug in the code, name it in the done report and change nothing for it.

Agents reported missing or outdated text in the developer skills, and no scribe has handled those reports. They are copied in `.claude/maestro-tasks/notes/skill-gap-reports-2026-12-29.md` (tasks 290 to 428). About 30 gaps name these skills: guard-design, workers-and-landing, installing-maestro, updating-maestro, maestro-review-checklist, maestro-architecture, managers-rail, plugin-libs-parity, test-maestro (test-maestro-desktop in the report, its old name), agents-view and workflow-view. The reports' other fields (new rules, files added, process changes) count too when no skill covers them.

The reports are up to two weeks old and the skills have changed many times since. Check every gap against the current skill text and the current code before writing anything; never copy a report's claim unchecked. Each gap gets one outcome: already covered (say where), fixed (say where), obsolete (the code changed again), or left out because it would not change what an agent does.

The user wants loaded context kept as low as possible. Correct or replace outdated text rather than adding beside it, put detail in the matching sub-concept file and not in the SKILL.md, and state each fact once. A gap reported several times comes first: four reports say the review checklist does not tell a confined reviewer which read-only commands work and which are refused.

## Acceptance criteria

- [ ] A table in `.claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md` lists every gap of the 19 reports with its outcome (covered, fixed, obsolete, left out) and the file and section, or the reason
- [ ] Every statement added or changed was checked against the current code, and the reviewer confirms this on the changed statements
- [ ] The review checklist says in a few lines which read-only commands a confined reviewer can run and which common forms are refused
- [ ] No SKILL.md is larger than before by more than 300 bytes, and the done report gives the size of each changed SKILL.md before and after; no existing size limit is raised
- [ ] No file under plugins/ and no source or test file changes, except a wording test that pins a sentence this task corrects
- [ ] The full verification passes at the landing

## Touched surfaces

- .claude/skills/{guard-design,installing-maestro,maestro-architecture,maestro-review-checklist,updating-maestro,workers-and-landing}/ (SKILL.md and sub-concepts)
- apps/maestro/.claude/skills/{managers-rail,plugin-libs-parity,test-maestro,agents-view,workflow-view}/ (SKILL.md and sub-concepts)
- .claude/maestro-tasks/notes/skill-gap-outcomes-2026-12-29.md (new)
- parallel OK with 441, 442 and 443 (epic manager-sidebar; they change managers-rail, 442 also workers-and-landing manager-page.md): whoever merges second takes main in and keeps both changes
- parallel OK with 437 (on hold, also changes several of these skills): 437 takes this task's text in when it restarts
- The manager, not the worker, drops the 19 original reports after the merge (gap-reports --drop)

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q101 (2026-12-29T19:45:15.562Z)

Question:

> # 444: reviewer FAIL, no route in workflow "Documentation"
>
> Blocked: the workflow "Documentation" (@scribe only; @reviewer added by hand to the plan for the task's reviewer criterion) has no condition edge for the reviewer's `HANDOFF: fail`.
>
> Reviewer FAIL findings (payload: .claude/channels/task-444/scribe/reviewer.md, main checkout):
> - Criterion 3: the checklist SKILL.md line gives the short form `tools.Bash({command})`, which is refused (repl-code.ts:719 needs literal values). Neither the line nor confined-commands.md says that a wrapper helper, `$` and `tools.Skill` are refused too.
> - Criterion 1: the outcomes table is missing rows for 316 (shellStdin), 325 (`cat f | bash`; brace expansion before globbing), 398 (worker-coverage.ts) and the reports' other fields. It has an extra 087/092 row that is not among the 19. The 329 virtiofs row should be "covered" (no-follow-fs.ts confirmEntryFd; guard-design unsandboxed-writes.md:8).
> - Doubts: herdr-relay.md:50 still uses the old pane-id form; `just typecheck` is missing from the allowed list.
> Passing: size limits (checklist SKILL.md 3892→4100, workers-and-landing 18567→18648), nothing under plugins/, no source or test file changed; affected-tests 706 passed; lint ok.
>
> Options:
> 1. Loop back: resume @scribe with the reviewer payload, then re-run @reviewer (`plan-step "@scribe" pending`). **My pick**; I'll assume this if no answer.
> 2. Stop the task here and release it.
> 3. Switch to a workflow with a fail edge (none exists for documentation plus review).

Answer:

> Option 1. Resume @scribe with the reviewer's payload, then have @reviewer check only the changed statements and the outcomes table.
>
> - Fix every finding. Criterion 1 means one row per gap of the 19 reports, plus one per entry of their other fields that no skill covers. Drop the extra 087/092 row, unless it documents a correction you made on the way: then list it apart from the 19.
> - Settle both doubts too: check the pane-id form in herdr-relay.md against the current code and correct it if it is old; add `just typecheck` to the allowed list only if the guard's code allows it.
> - Keep the size limits: details go in confined-commands.md, not in the checklist's SKILL.md.
> - If @reviewer fails it again on the same criteria, stop and send me a question instead of a third round.
>
> This is not an approval; your commit stop is unchanged.
