# Report r381: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Written: 2026-12-28T14:43:05.623Z
- From session: token-saving-422

# 422 done: plugin skill descriptions about half as long; channel instructions shorter

Outcome: done. Commit: e0788709a693e41d09ec3b795fd407fb00a49e23 on task-422 (base 35f42595), committed with the user's approval r380.
What ran on the committed code, after the host's runtime refresh:
- vitest, 8 files (parity, skill-choice-check-422, plugin-skill-descriptions-422, 337, 246, 412, 251, land-the-task-core-420): 120 passed
- plugin-skill-descriptions-422 again after its comment line: 5 passed
- just typecheck: ok
- just check: Prettier clean
Full verification left to the landing (the tested run of the merge turn).

Check command criterion met:
- First run: rows 0 to 22 matched.
- Row 23 errored because of a script bug (fixed in rounds 3 and 4). Its rerun gave none / none.
- Output: .claude/maestro-tasks/notes/422-check-output.md, for the merge request.

The host refresh ran: .claude/maestro.json and .claude/agent-forks.json are at 0.16.175 and in the commit.

## Descriptions, old and new (characters): 4,484 before, 2,390 after; the longest is now 241
| skill | old | new | new text |
|---|---|---|---|
| confidence-check | 155 | 107 | Scores confidence before implementing, with go/no-go gates. Use when a workflow's start skills call for it. |
| create-marketplace | 252 | 116 | Creates or finishes a plugin marketplace. Use when the user asks to create, scaffold or set up a plugin marketplace. |
| create-plugin | 263 | 133 | Creates or finishes a plugin in a local marketplace. Use when the user asks to add, create or register a plugin, or write its README. |
| create-skill | 247 | 137 | Creates a Claude Code skill or finishes a scaffolded one. Use when the user asks to add, create or scaffold a skill, or write a SKILL.md. |
| create-subagent | 265 | 155 | Creates a Claude Code subagent or finishes a scaffolded one. Use when the user asks to add, create or scaffold an agent or subagent, or write an AGENTS.md. |
| create-workflow | 332 | 142 | Adds a workflow to maestro.json. Use when the user asks to add, create or design a Maestro workflow, or the orchestrator finds none that fits. |
| land-the-task | 351 | 184 | Lands a finished Maestro task by merging, after the user approves. Use as a project's landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task. |
| land-the-task-with-pr | 375 | 197 | Lands a finished Maestro task through a pull request, never merging. Use as a project's landing skill (landing_skill) for review by pull request, or when the user asks to open a PR for a done task. |
| maestro-help | 284 | 152 | Explains the Maestro desktop app and its Claude Code tooling; sends general Claude Code questions to the docs. Use when the user asks how Maestro works. |
| maestro-manager | 563 | 241 | Coordinates an epic of Maestro tasks, or a lone task, run by other sessions. Use to manage, open or resume an epic or lone task; on a worker's report or manager review request; or on a note from another epic's manager. Load once per session. |
| maestro-post-mortem | 314 | 189 | Reviews the current Maestro session from its log and offers fixes. Use when the user asks for a post-mortem, retro or session review, what went wrong, or to tighten their setup after a run. |
| maestro-team-meeting | 274 | 166 | The project's Maestro subagents review its setup and propose changes. Use when the user asks for a team meeting, an agent review of the setup, or a retro after a run. |
| maestro-update | 355 | 168 | Refreshes the project's Maestro runtime and orchestrator. Use after hand-editing maestro.json, when the runtime or handoff table is outdated, or to check forked agents. |
| to-maestro-tasks | 199 | 164 | Turns a plan, spec or idea into Maestro tasks and epics. Use when the user wants to create Maestro tasks, plan or expand an epic, or explain or show a plan or task. |
| update-workflow | 255 | 139 | Changes an existing workflow in maestro.json. Use when the user asks to change, edit or rewire a Maestro workflow, or add or remove a step. |
The old texts are at base 35f425958bda4ef6395ae285273b635df8646642 (`git -C /Users/samuel-d/Documents/gits/maestro-task-422 diff 35f42595 -- plugins/maestro/skills`).

## Where each dropped fact lives
- Already in the skill bodies:
  - create-*: the layouts, README, private repos and auto-update
  - create-workflow: the declarative spec and grounding a vague need in the project's agents
  - land-the-task: its steps
  - land-the-task-with-pr: that it runs land-the-task, uses pr_skill and records pr-opened
  - maestro-help: the app areas
  - maestro-manager: spawning, approvals, questions, merges, other epics, "by number", and its load rule
  - post-mortem: the session log and context
  - team-meeting: the one approved batch
  - maestro-update: scripts, re-render, forked-agent template, newer plugin
  - to-maestro-tasks: visualize
  - update-workflow: the spec read first so the request applies as a diff
  - confidence-check: the rubric
- Moved into a body: the git:create-pr default of land-the-task-with-pr, now in its PR-READY row.
- Safe to drop:
  - team-meeting "from their roles": it describes the method, not something a user asks for
  - create-workflow "a kind of task no existing workflow covers": "design a workflow" and "finds none that fits" cover it
  - manager "asks a session to manage a set of tasks": a set of tasks is managed as an epic, and the check command tries "Manage tasks 410 to 414"
  - manager "coordinate": the description starts with "Coordinates"
  - maestro-update "pull scripts from a newer plugin": "runtime outdated" covers it

## Channel instructions: 819 -> 580 characters (test 337 caps them at INSTRUCTIONS_MAX = 580)
- All six points are kept, and the safety line is unchanged.
- "Nothing to read or acknowledge" is now only in the test event's own text, which test 246 checks.
- "A compaction keeping the whole core needs no reload" is still checked against the manager core in test 412.

## Other criteria
- Who can start each skill is unchanged: the names, disable-model-invocation and user-invocable are pinned by plugin-skill-descriptions-422.test.ts.
- Size caps: the manager core has 578 characters spare under 14,000, and land-the-task is 11,815 of 12,000. No limit was raised and no base commit moved.
- plugin.json is bumped 0.16.174 -> 0.16.175.
- The cold review passed twice (the guarded channel script changed only its INSTRUCTIONS string).
- Docs: the rule bullet and the checklist line were left out (user decision, r380). A header comment in plugin-skill-descriptions-422.test.ts points to the check command instead.
- New test skill-choice-check-422.test.ts: 13 tests of outcome() (none vs real failure).

## Post-mortem notes
- Round 2: the check script's header said 44 calls instead of 48, after a grep miscount.
- Round 3: row 23 errored because an api_error text search matched null fields on every result message.
- Round 4: the test step found that a status code alone read as none. Fixed.
- The two out-of-scope docs edits by the scribe were rejected by the user.
- The project's type check does not cover test files (project-wide). The new test was type-checked once by hand.
