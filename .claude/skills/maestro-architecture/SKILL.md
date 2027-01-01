---
name: maestro-architecture
description: "How the Maestro runtime works: maestro.json to orchestrator, hooks and Step 0, skill and handoff injection, channels and run_id, session state. Use when asking how the orchestrator, hooks or handoffs behave, why a subagent missed skills or a payload, or which file is authoritative."
metadata:
  type: concept-skill
  version: "2.78"
  last-update: 1e37012778e4e320bc89ede1deb6b7c1b9494e7e
  cleaned-size: 18964
  cleaned-sub-size: 144951
---

# Maestro Runtime Architecture

The user invokes **`/maestro`**, which classifies the request, runs the Step 1 gates the project turned on (none by default), picks a configured workflow and dispatches subagents whose skills and handoff rules hooks inject at runtime from `.claude/maestro.json`.

This skill covers the **runtime** half, which exists only inside a Claude session. The **authoring** half is the desktop app (`apps/maestro`; skills `workflow-view`, `rule-view`): deterministic node code that needs no model. They meet at `.claude/maestro.json` and nowhere else; there is no transport between them.

```
authoring (apps/maestro, no session)     runtime (session only)
  /workflows + /rules canvas      ──▶    .claude/maestro.json   ──▶   orchestrator + hooks
        saveConfig() writes it              (source of truth)          read it every session
```

How the files get into a project (app `/maestro` route, `/maestro-install`, `/maestro-update`, uninstall and purge, staleness): the `installing-maestro` skill. An install seeds a graph only when `maestro.json` is absent and never authors one; the `rules` slice starts empty, since placing rule files is `maestro-apply-rules.js`'s job.

Backticked numbers (`348`) are task ids, used across the project's skills.

## Runtime lifecycle (one session)

```
User invokes /maestro
  ▼
UserPromptExpansion (matcher "maestro") → maestro-step0.js
  • Step 0, before the prompt reaches the model: runtime readiness + forked agents. Healthy ⇒ silent.
    Behind ⇒ one instruction. Not installed ⇒ exit 2, the invocation never happens. A project NEWER
    than the plugin is not behind (`087`): one notice ("update the plugin"), session continues.
    `secret_scan` on but no scan copy in this clone's git hooks folder (`432`): one notice, never a block.
  ▼
Orchestrator (.claude/skills/maestro/SKILL.md); it has no Step 0 of its own
  Step 1  optional gates: do what the injected `maestro-step1-gates.cjs` line says
  Step 2  classify → maestro-set-session-workflow.cjs "<workflow>": writes workflow,
          generated_instances and the plan (`348`) to this session's session.json; ends any team meeting
  Step 3  run the success path. No TaskCreate (`083`): `plan-step` marks steps in session.json.
          Agent choice (`203`): the project's .claude/agents/<name>.md first, `maestro:<name>` only when
          the plugin ships it; built-in and other plugins' agents keep their name.
          A denied agent channel write is not retried by resuming: the orchestrator writes the file
          from the returned payload (`104`, channels.md)
  Step 4  `done` (does not commit). Refuses while a planned step, reviews included, is unfinished, or
          a workflow agent's stop is still unflagged in `pending_interim` (`203`). In a worktree it
          offers a user-approved commit before any merge; every command handed to the user carries
          absolute paths (the session's cwd IS the worktree). Then the optional task-routing nudge (`046`)
  Step 5  post mortem: notes in the task file, the always-on /maestro-post-mortem question (`049`);
          in an epic the worker records its own items before Step 6 (`252`)
  Step 6  epic report, only when `done` printed the command (`084`). A done report is REFUSED unless it
          names an existing commit on the task branch (`170`), and always while `origin/HEAD` is unset
          (`182`); a non-done report on a done task needs no findable commit (`221`)
          a Docker worker whose end skill commits reports once, after that commit (`428`)
  Step 7  end skills (injected `maestro-end-skills.cjs` line, `089`), the `landing_skill` last (`192`);
          `land-the-task-with-pr` ends in a PR, so no merge step (`193`)
  Step 8  merge. A main-checkout task merges the same way after `switch-back`. `merge` verifies (`170`);
          a containerized worker never merges, the host does (`189`). Detail: task-queue's landing
  ▼ (each Task → subagent)
SubagentStart (matcher ".*") → maestro-inject-agent-context.js
  • first run of an agent_id: skills + condition-edge routing + payload protocol + reply format, and
    this run's lane files inlined, then retired
  • resumed run: Claude Code DROPS the whole additionalContext (`088`); lane files go by path in the
    orchestrator's SendMessage (agent-resume.md)
  • workflow not resolvable ⇒ ⚠️ warning prepended, skills may be a union
  • everything fits the 8,500-character starting-context budget (`300`, hooks.md)
  ▼
Subagent runs, writes its payload, ends with a HANDOFF: line (final text, or inside a
SubagentHandback/SendMessage call, recovered from the transcript)
  • SubagentStop judges it; a stop with no hand-back call yet is an INTERIM stop (`160`), held in
    `pending_interim` and judged by `handoff-issues`
  • UserPromptSubmit (maestro-next-action.js, `348`), in no fixed order with it, settles the run once
    and prints one NEXT / STOP / RUN / WAIT / ASK line (next-action.md)
  ▼
Orchestrator follows that line. `handoff-issues` lists judged problems (missing label, unknown route,
missing payload); `handoff-issues --final` after the path's last agent step also flags that stop (`203`)

every tool call, all agents: PreToolUse (".*") → maestro-session-log.js → one line in log.jsonl

SessionEnd → maestro-session-cleanup.sh (plugin) / .cjs (project copy)
  • a FINAL end keeps the directory 7 days, marked ended (`443`); a resumable `reason` keeps it too and logs one
    `session_end` line (`077`, `159`)
  • channels sweep: a final end retires the own scope's .consumed/ and .context/ outright (`300`), a
    resumable one only ages them; everything else goes after 14 days (`144`), skill-gap reports excepted
  • a finished task's folder is cleaned on any reason, and again at SessionStart (`416`, channels.md)
```

## Where the detail lives

| Sub-concept | Covers |
| --- | --- |
| [`next-action.md`](sub-concepts/next-action.md) | The computed next action (`348`): the printed lines, how the plan is built and kept, when a report settles, loop-backs and forward edges, the `stop` and `runtime` text commands |
| [`review-gate.md`](sub-concepts/review-gate.md) | The human-review gate, the **Manager review** (brief, request, verdict, redirect cap, fallback), test results at a review |
| [`epics-and-workers.md`](sub-concepts/epics-and-workers.md) | Sessions in an epic: authority and approval routes, messages to workers, the doorbell (`246`, its test rule `413`) and the channel-flag bullet (`249`), Docker status line (`283`), plain container commands (`324`), Prune; pointers to the owning skills |
| [`hooks.md`](sub-concepts/hooks.md) | Every hook: event, matcher, script, effect. The two copies of every script and which wins. Step 0 traps. Refusals per run. The starting-context budget (`300`) |
| [`worker-image.md`](sub-concepts/worker-image.md) | Docker worker only: secret denials, worker secrets, the project's own image and its rebuild rule |
| [`session-state.md`](sub-concepts/session-state.md) | `maestro.json` and the per-session directory (`064`), `log.jsonl` entry kinds, which session am I |
| [`session-end-reasons.md`](sub-concepts/session-end-reasons.md) | Which SessionEnd `reason` values are resumable, and the rule both cleanup twins share (`077`) |
| [`handoff-contract.md`](sub-concepts/handoff-contract.md) | The injected blocks, `handoff_details` resolution, what happens with a `HANDOFF:` line, near-miss labels (`198`), always-inline parts |
| [`channels.md`](sub-concepts/channels.md) | `.claude/channels/`: scope (`144`), `run_id`, retirement, the scribe lane (`112`), restore after a restart (`159`), worktree paths (`163`), `.context/` spill |
| [`step-gates.md`](sub-concepts/step-gates.md) | Text injected into the orchestrator: Step 1 gates (`032`), the task-routing nudge (`046`), the post-mortem prompt (`049`) |
| [`agent-resume.md`](sub-concepts/agent-resume.md) | Why a loop-back resumes an agent (`039`), its short injection (`040`), payload by path (`088`) |
| [`herdr-relay.md`](sub-concepts/herdr-relay.md) | Docker workers in the herdr sidebar (`217`); a manager's stored resume command (`394`) |
| [`team-meeting.md`](sub-concepts/team-meeting.md) | The `meeting` flag, what participants get, the write guard's meeting dir, how a meeting ends |

## Common questions

| Question | Look at |
| --- | --- |
| Why didn't a subagent get its skills? | the workflow in this session's `maestro_sessions/<id>/session.json` (was `maestro-set-session-workflow.cjs` run?); the instance's `agent` must equal the subagent's `name`; the skill must be a real project skill |
| Why are the wrong skills injected? | no or mismatched active workflow → union across workflows (the injected `⚠️ warning` says so) |
| Why does a confined agent (reviewer, refactor) get SKILL.md paths instead of skill names? (`358`) | `skillReadPaths` in `skill-resolve.ts`; `tools.Skill` stays refused, see `guard-design` |
| Why does a renamed fork (`reviewer--cold-review`) get its template's handoffs, scribe lane or test hints? (`350`) | `roleOf` / `roleResolver(roleRoots(...))` in `fork-template.ts` reads the project's and the main checkout's `agent-forks.json`; pair fallback in `handoff-contract.md` |
| Where does a node's agent type come from? (`364`) | `nodeAgent` in `success-path.ts`, the one lookup `handoff-routes.ts` and `handback-judge.ts` use. A dangling instance falls back to `node.instance`; `laterSuccessSteps` and `plan.ts` keep their own lookups |
| How do I change the orchestrator, or why did my edit to its steps disappear? | edit `.claude/skills/maestro/SKILL.md` **outside** the `Maestro:*` markers; the regions are re-synced on every install/update. To change those, edit `templates/maestro/SKILL.md` in the plugin |
| The HANDOFFS list is stale | `/maestro-update` (re-renders from `maestro.json`) |
| An entry names a skill that no longer exists | `/maestro-update` step 5 runs `maestro-stale-refs.cjs`; see "Dangling and unconfirmed skills" below |
| How do I turn Maestro off? | `/maestro-uninstall`; `--purge` also removes the orchestrator skill, scripts and `maestro.json` |
| How did this session go? | `/maestro-post-mortem`; see "Post-mortem digest" below |
| How do I edit the graph without a session? | the desktop app: `/workflows`, `/rules`. A save renders the orchestrator and applies rules in the same call |
| A payload wasn't delivered, or looks stale | `.claude/channels/<scope>/<receiver>/<sender>.<n>.md`: still there = undelivered; under `<scope>/.consumed/<receiver>/` = read. A file in another scope (`144`: `task-<NNN>` from `active_task`, else `session-<id8>`) is never delivered. A `run_id` (first line) that differs from this session's is mentioned, not inlined. Scribe gap reports are the exception (`112`). See `channels.md` |
| Why did a condition edge resume an agent, or spawn a fresh one? (`039`) | `maestro-resume-target.cjs` prints the `agent_id` of a completed run of that type this session. It prints nothing (cold `Task`) with no completed run, or when the workflow maps that type to more than one instance |
| A resumed agent got little context, or says its channel file doesn't exist (`040`, `088`) | Expected: a resume sees no injected context. The orchestrator must name every `deliver: <file>` line in its `SendMessage`; a `missing:` line means the sender never wrote it. See `agent-resume.md` |
| A "team meeting in progress" notice, or a write blocked outside `meeting/` | `session.json` has a `meeting` listing that agent type. Starting a workflow or `maestro-team-meeting.cjs end` removes it |
| A duplicate-agent banner or warning (`041`), or a generated-step issue (`351`) | `duplicateAgentTypes` and `generatedStepIssues` in `config-validate.ts`: they report, never repair. Call sites: `maestro-config-model` |
| A gate denies with "cannot be confirmed" / "no maestro.json is trusted" (`289`) | `gateProjectConfig` returned `refused`: "Things that bite", first bullet |

### Dangling and unconfirmed skills

`maestro-stale-refs.cjs` (backed by `lib/maestro-skill-availability.cjs`) reports dangling ids.

- **Switched-off skills count too (`142`)**: `skill-disabled` / `bundled-skills-disabled`, from `skillOverrides` "off", `enabledPlugins` false or `disableBundledSkills`, merged user < project `settings.json` < `settings.local.json`. One shared decision, `skillDisabledReason` in `skill-availability.ts`, also used by the app's skill lists; there, unreadable settings fall back to "listed".
- **An unreadable settings file gives `unconfirmed`, not dangling (`226`)**, plus `unconfirmedNote`, because a plugin may be enabled in that file. `whyUnavailable` returns `null` for such an id, and the strict seed check `firstAvailableSkill` does not seed it.
- **Inside the Linux Bash sandbox a user plugin's skill reads `unconfirmed` (`306`), as expected.** The sandbox hides `~/.claude/settings.json`, so it looks missing; `SANDBOX_RUNTIME=1` is the only signal. Only plugins with a `scope: "user"` record in `installed_plugins.json` get this; one with no record stays `dangling`. The note's `! node …` command re-runs the check outside the sandbox and settles it.
- **Plugin hints**: a root `scribe.config.json` or a legacy `.claude/concept-skills.json` without `code-graph` enabled gets an enable or install hint. The seeded design check comes from `seedSkillsFor` over `DESIGN_CHECK_CANDIDATES` (first available wins), so a project without the plugin seeds none.

### Where a fix goes (`460`)

`plugins/maestro/skills/maestro-post-mortem/references/fix-placement.md` is the one copy of the order of places, the one-line
justification, the traps and the past-fix search. Never copy the order into a caller. Readers: the post-mortem's fix step
(`explore-fixes.md`), the manager's `post-mortem-review.md`, the team meeting's moderator before the approval table, and
`update-workflow`/`create-workflow` only for a request that describes a problem. An epic worker never reads it. How to edit each
kind of place stays in the team meeting's `apply-kinds.md` (its table, and the places below it: a new rule, orchestrator text, `/maestro-update`). The post-mortem skill also reviews problems already written in a task
file, without the digest.

### Post-mortem digest

`maestro-post-mortem.js` reads the invoking session's `log.jsonl` (read-only). **Run it mid-session: a final `SessionEnd` keeps the folder 7 days (`443`), but a log can still be read after the session ends.** `--session <id>` picks another; with no id resolvable it lists the sessions rather than digest an arbitrary one.

- One row per `agent_id`: a resume's dispatch is folded in, the last handoff wins.
- A judged final stop is tallied under its issue kind (`contradiction`, `blocked`, `unrouted`, `missing_payload`, `missing HANDOFF`) and every non-success outcome is a Problem, so a `success` without its route payload reads `missing_payload` (`169`).
- An unfinished interim stop is read from its `interim_settled` record; a missing HANDOFF is inferred from the log only when there is no such record (`160`).
- An agent on no workflow (dispatch without `offered_skills`, `172`) is a helper: `helper (no HANDOFF expected)`, not a Problem, unless it never stopped (`no-return`).

## Things that bite

These cut across the sub-concepts, which carry their own traps.

- **Excluded commands run the protected installed copy, and gates trust only a provable `maestro.json` (`289`).** A sandbox exclusion names the absolute copy recorded in `installed_plugins.json`. The approval guard, the human-review gate and the worker-question gate read their config only through `gateProjectConfig` (`gate-project.ts`), never `<cwd>/.claude/maestro.json`:

  | Where the project root is | Config read |
  | --- | --- |
  | a main checkout, or no git checkout | its own `.claude/maestro.json` |
  | a Maestro worktree whose main is confirmed | main's file at the same relative path, never the worktree's own (its worker writes it); it must exist, be `version: 3`, and hold `approvals_in_manager`/`manager_approval` only as booleans |
  | anything it cannot prove | `{ refused }`, and the gate **denies** |

  Main is proven only from Maestro's layout (`<repo>-task-<N>` or `<repo>-freeform-<id>` next to `<repo>`) plus the `.git` file → `.git/worktrees/<name>` → `commondir` chain back to main's own `.git` folder, never from what the worktree says. Refused also: a root under a `.claude` or `.git` folder, a checkout built inside a linked worktree or posing in the layout, a link anywhere from the checkout down to the file, a hard-linked or special file, and any filesystem error other than "missing" (`UncheckablePath`). Names compare case- and Unicode-folded (`foldName`). Only the Docker-worker merge stays excluded; the host merge is a `!` line. Details: `installing-maestro`, `workers-and-landing`, `guard-design`.
- **An excluded run never depends on the current folder (`344`).** A `!` shell can sit in a deleted folder, where `process.cwd()` throws `ENOENT: uv_cwd`. `applyExcludedRun` (`protected-plugin.ts`) passes `""` on failure; `hardenExcludedRun` then finds the checkout from `CLAUDE_PROJECT_DIR`, else the cwd, else main (the absolute `--project`), and `chdir`s into it. Rule for any script the `maestro-update` flow runs: an absolute `--project` decides the run, and nothing calls `process.cwd()` before that is settled.
- **Linux bubblewrap blocks a worker's commit on its branch (`218`).** The granted ref is its own bind mount, so git cannot rename its lock over it: `couldn't set 'refs/heads/task-NNN'` (`293`), or `Read-only file system` where `refs/heads/` is read-only. Workaround: commit detached, then the sandbox-excluded `maestro-advance-branch.cjs`, run from the installed plugin, moves the branch (fast-forward only). The exclusion is granted only when no folder the worker can write holds the helper. The grant is not a boundary: Claude Code grants the whole shared `.git` anyway. Limits: `task-queue`'s `sub-concepts/task-claims.md`.
- **The orchestrator opens no source file before its first dispatch (`419`).** Steps 1–3 route from the request, the task file and the skill list. The published template is capped at 14,000 characters (`orchestrator-template-commands.test.ts`), so the late-step procedures live in `runtime-instructions.ts`, printed by `runtime <part>`.
- **`maestro.json` is the single source of truth.** After a hand-edit, run `/maestro-update` to re-render the orchestrator.
- **Managed regions of `maestro/SKILL.md` get overwritten.** `Maestro:STEPS` and `Maestro:PRINCIPLES` are re-synced from `templates/maestro/SKILL.md` by `/maestro-install` and `/maestro-update`; `Maestro:HANDOFFS` is rendered from `maestro.json` and carried across a sync. Everything outside the markers is the user's and never touched, so content the template adds outside a region reaches new installs only. Region list: `MANAGED_REGIONS` in `scripts/lib/maestro-skill-regions.cjs`; add a region rather than widen one, which shrinks the user's space.
- **A `SKILL.md` with no `Maestro:STEPS` marker is migrated, not synced**: backed up to `SKILL.md.bak`, replaced by the template, reported as `orchestratorSkill.action === "migrated"`. Both install skills surface that and offer to re-apply prose from the `.bak`.
- **A task's `Skills to use` can name a skill outside the root `.claude/skills`, which the Skill tool won't find (`061`).** On "Unknown skill", Step 3 runs `node .claude/scripts/maestro-resolve-skill-path.cjs "<name>"`: it prints a `SKILL.md` path to `Read`, or nothing when the id is no project skill (a typo, a plugin skill), which is not an error.
- **A hook's `additionalContext` over 10,000 characters is not delivered whole (`300`).** The agent gets a 2,000-character preview plus a path the sandbox cannot read. Never raise the 8,500 budget; `MAESTRO_CONTEXT_BUDGET` can only lower it.
- **One stop can fire the stop hook twice (`152`).** Append to `handoff_issues` only through `appendHandoffIssue`, which lists an issue once per `kind|agent_id|files`.
- **Observed in live runs:** Claude Code honours a PreToolUse deny on both `SendMessage` and `AskUserQuestion` (`137`, `154`). A subagent's channel write from a worktree is denied only intermittently, so one clean write proves nothing. A resumed agent asked only to re-verify may re-send its old report as a second handoff entry, which then is its latest record.
