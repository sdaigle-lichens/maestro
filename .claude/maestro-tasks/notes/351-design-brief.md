# 351 design brief (code-architecture-design, run by the orchestrator at Step 1)

Input: option A of notes/349-sizing.md (user-approved 2026-12-18, items 1-9 + review findings). This brief only fixes the module shape on top of it; it does not reopen the option.

**Module:** `generated-agents.ts` (apps/maestro/src/core): makes the project's generated step agents match maestro.json. For every instance that has a `step`, it writes `.claude/agents/<base>--<step-slug>.md` from the base's current body and stamps a `generated` fork record. It removes orphans and writes the slim pair when `payload` is "paths only".

**Concepts touched:** agent-fork-sync (fork record, `hashAgentBody`/`mergeForkBody`, `computeAgentSync` stays read-only), maestro-config-model (instance gains `step`, `payload`; workflows slice), workflow-view (canvas, picker, duplicate banner), guard-design (new PreToolUse Agent guard), maestro-architecture (render script, inject hook, 348 plan), installing-maestro (hook registrations, both manifests). It reuses 350's `roleOf`/`forkTemplateOf`, the pair fallback and the report fallback, and 364's shared node-to-agent lookup. It builds no second path for any of them.

**Interface:**
- `planGeneratedAgents(config, sources): GeneratedPlan`. This step is pure. `sources` resolves a base name to `{body, tier, record?}`, checking the project's `.claude/agents` first, then the user tier, then the plugin tier. It returns `{ writes: {path, content}[], records: Record<name, ForkRecord>, removals: string[], problems: string[] }`.
- `syncGeneratedAgents(projectRoot, opts): GeneratedPlan`. It reads the inputs, runs the plan and applies it. The writes are idempotent: an unchanged file is not rewritten, so its mtime and bytes stay as they were.
- `stepSlug(step)` and `generatedAgentName(base, step)`. Both are exported because the canvas, the spec parser, the validator and the guard all need the same name.
- Invariants:
  - The name is `<base>--<slug>`. The instance id equals the agent name, and `step` keeps the user's text.
  - The base is never itself a generated agent.
  - Two instances with the same `step` slug in one workflow are refused.
  - The same step in another workflow reuses the instance.
  - The record has `generated: true` and copies the base record's tier and source, or uses tier `project` when the base has no record. It stamps `acknowledgedFrom` with the current template state on every regeneration.
  - Orphans are removed only when their record says `generated`. A hand-made file is never deleted.
- Error modes: a missing base is reported in `problems` and nothing is written for that step; the save does not fail. A name that collides with a hand-made project agent that has no `generated` record is a problem, and that file is not overwritten.
- Ordering: generation runs inside `maestro-render-orchestrator.cjs`, before HANDOFFS is rendered, through a `plugin-entries` lib. Every save path (app `save.ts`, workflow spec, `/maestro-update`) already calls that script outside the sandbox.

**Hidden behind it:** where the base comes from (project first), copying the tier and record, the `acknowledgedFrom` stamp that quiets older apps, the slim pair, orphan cleanup and idempotent writes. Without this module, each save path would carry all of that by hand.

**Seam:** the `sources` resolver is the only seam. The project's files are local-substitutable (tests run against a temp directory), so there is no port. The fs-applying wrapper is the production adapter.
Consumers read only the record's `generated` flag and the shared name helpers:
- `agent-sync` skips generated records.
- `meeting-mode` and metrics filter them out.
- The app lists and checklist hide them and resolve avatar, type and tag through the base.
- The validator's new check flags an instance with a `step` whose file is missing or whose name is wrong.
- The guard `maestro-agent-step-guard.js` denies an Agent/Task call when `subagent_type` is the `agent` of an instance that has a `step` and its file is missing. It is registered in `hooks.json`, `hook-registrations.ts`, `install.ts` and `maestro-install.js`.

**Alternatives rejected:**
- Generating in `save.ts` only: the terminal and `/maestro-update` paths would miss it.
- Generating lazily at dispatch in the inject hook: Claude Code loads agents at session start, so the file must already exist and be committed.
- Every instance as a project agent (345-B) and named forks (C): both were rejected in note 349.

**Tests:** all go through `planGeneratedAgents` and `syncGeneratedAgents` against temp projects:
- generation from a project base and from a plugin base;
- regeneration after the base changes;
- idempotence (mtime unchanged);
- orphan removal that never touches a hand-made file;
- the record stamp, and an older app's `computeAgentSync` seeing the agent as in step;
- the slim pair for "paths only";
- the duplicate step refused.
Beyond the module itself:
- the guard script, spawned for real;
- 348's plan advancing on a `reviewer--cold-review` report;
- 395's reproduction test with the node renamed;
- the parity test.
No existing test is deleted. The tests asserting the "Fork X" duplicate message change to the new text.

**Open questions:** none to decide before building. The probe (whether Claude Code loads agents mid-session, and whether PreToolUse runs before the unknown-agent check) is a build step. It needs a throwaway HOME or the user, and its result is recorded before the guard is written. The guard-design SKILL.md lines and the `.claude/scripts` mirrors are the user's to apply (`! pnpm refresh:runtime`).
