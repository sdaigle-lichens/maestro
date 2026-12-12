---
name: maestro-post-mortem
description: "Runs a retrospective on the current Maestro session — reads the ephemeral session log (.claude/maestro_sessions/<session_id>/log.jsonl) and couples it with this session's own context to flag what could have gone better (false typecheck/test errors, redundant file reads/edits, wrong decisions or assumptions, bad handoffs), then offers to propose and apply fixes. Use when the user wants a post-mortem, retro, or session review, asks what went wrong / what could have gone better, or wants to tighten their Maestro setup after a run."
---

# Maestro Post-Mortem

Look back over the current Maestro session and find what could have gone better. The Maestro hooks record an objective timeline of every tool call, subagent dispatch, and handoff to this session's own `.claude/maestro_sessions/<session_id>/log.jsonl`; you also carry the **conversation context** of this session. Coupling the two lets you spot wasted work and bad calls — and turn them into concrete fixes.

This is read-and-reason first; it never changes anything until the user opts in.

## Workflow

1. **Check for prior art.** If a Post-Mortem section and/or a `postmortems.log` excerpt were injected as context above, use them in step 4: for any snag that matches one, say so explicitly and note what (if anything) was already tried — don't re-propose an untried-looking fix that was, in fact, already tried and didn't hold. If nothing was injected, there's no prior art — proceed as usual.

2. **Generate the digest.** The log embeds full subagent input/output, so don't read it raw — run the helper, which condenses it:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-post-mortem.js" .
   ```

   It digests **the session you are in** by default. If it reports **no session log found**, tell the user the post-mortem must run **during an active Maestro session** (or on a stopped one whose log still exists, see below) — the log is ephemeral and is wiped at `SessionEnd` — then stop.

   To digest a **stopped session** whose log still exists (for example a stopped Docker worker's task worktree), pass that worktree's project path and the session id: `node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-post-mortem.js" <worktree-path> --session <id>`. The path need not be the current project. Because the log is wiped at `SessionEnd`, a stopped session's log exists only while that session has not ended cleanly. If instead it **lists the available sessions**, it could not tell which session it was invoked from; show the user the list and re-run with `--session <id>` once they pick one. (The digest also accepts `--json` if you'd rather parse it.)

3. **Couple the digest with this session's context.** The digest is the objective record (what ran, how often, which handoffs returned what). Your conversation context supplies the things the log can't: _why_ you did something, which errors were real vs. spurious, where you went down a dead end, and which assumptions turned out wrong. Read the digest's flags as **leads, not verdicts** — confirm or dismiss each against what actually happened.

4. **Produce the post-mortem.** Write a tight, impact-ranked list of snags. Useful categories:
   - **Redundant work** — files read or edited more than they needed to be (use the digest's repeated-read / edit-churn flags, but only keep the ones that were genuinely avoidable).
   - **False or flaky checks** — typecheck/test/lint runs (listed in the digest) that errored on non-issues, or errored then passed unchanged. Cross-check against what you saw.
   - **Questionable decisions / assumptions** — choices that cost time or headed the wrong way; assumptions that later proved false.
   - **Handoff issues** — `no-return` or `unknown` handoffs, runs the digest lists under Problems with a judged issue (`missing HANDOFF`, `contradiction`, `blocked`, `unrouted`, `missing_payload`), condition reroutes, or dispatch inputs that were under- or mis-scoped so a subagent worked off the wrong brief.

   For each snag give: **what happened**, **evidence** (a digest line or a moment from context), and **why it was suboptimal**. Fold in whatever step 1 turned up: a snag matching an already-`## Post-Mortem`-flagged problem on the active task, or a prior entry in `postmortems.log`, should say so instead of being presented as freshly discovered.

5. **Offer to explore fixes.** Ask the user which snags they want to address — don't fix unprompted. For each one they pick, first **check the fix before proposing it**: a fix drawn from the digest alone can undo a deliberate choice or add something that already exists.
   - Read the skill that covers the affected area (under `.claude/skills`), and search the earlier task files (under `.claude/maestro-tasks`) and the project's docs for the behaviour. If an earlier task or a skill documents a deliberate opposite choice, say so and propose finding out why the existing fix did not hold instead of reversing that decision.
   - Ask whether the project's own skills or the runtime already handle the behaviour the fix would add. If so, drop the proposal and report it as "already covered by <skill>".
   - If the project has no skill for the area, mark the proposal "unchecked" rather than presenting it as verified.

   Then pick a concrete remediation mapped to the right Maestro lever and **apply it once they confirm**. If the snag corresponds to a bullet in the active task's `## Post-Mortem` section (from step 1), also update that bullet's `Fix:` line in place to describe what you applied — that's what lets a later run (or `postmortems.log`, once the ticket is deleted) show whether an attempted fix actually held.
   - tighten a subagent's prompt, or its handoff payload template at `.claude/handoffs/<sender>/<receiver>.md`
     (the project's own copy — editing it detaches it from the global default, which is what you want here)
   - add or adjust a skill/rule mapping — edit it on the Maestro desktop app's canvas (`apps/maestro`, which renders and applies on save), or hand-edit `.claude/maestro.json` and run `/maestro-update`
   - make a skill agents *should* be using actually usable: give it proper frontmatter (`name` + a `description` that names the files/logic it covers) so it registers and the description matches the task — a skill with no/weak description never gets loaded, so the agent reverse-engineers from source instead
   - retune where a skill lives: move it between an instance's `loaded_skills` (auto-load up front) and `referenced_skills` (load on demand) in `.claude/maestro.json` (then `/maestro-update`) when it was loaded too eagerly (context tax on unrelated tasks) or not eagerly enough (agent dove into source first)
   - adjust the orchestrator's prose in `.claude/skills/maestro/SKILL.md`
   - fix a workflow edge or a condition label that misrouted a handoff
   - wrong or missing workflow — no workflow matched the request, or the matched one has the wrong steps/routing for this kind of work: run `/create-workflow` to add one, or `/update-workflow` to change an existing one
   - or a plain process fix (e.g. "read the file once and reuse it", "run the typecheck only after the edit batch")

   Leave snags the user doesn't pick at the proposal stage.

## Inside an epic

A worker of an epic does not run the whole skill and never asks the user: before its done report it runs steps 2 to 4 itself and records each snag with `node .claude/scripts/maestro-epic.cjs post-mortem-add --task <task.md> --description ... --evidence ... [--topic ...] [--priority ...]` (`252`), applying no fix, because its session log is deleted when the session ends. The manager records its own the same way (`post-mortem-add <slug>`) and, when the user asks, lists only the unreviewed items with `post-mortem-review <slug>`, recommends a remedy for each (checked against earlier decisions, step 5) and records the user's choice with `post-mortem-decide`. Step 5 therefore belongs to the manager's review, after the user picks; a fix to skills, rules or settings is made only then.

## Notes

- The session log is **ephemeral and gitignored** — the whole `.claude/maestro_sessions/<session_id>/` directory is deleted at `SessionEnd`. Run this mid-session, while the evidence still exists; a stopped session can be digested only while its log survives (it was not ended cleanly), by passing its project path and `--session <id>`.
- **Each Claude Code session has its own log**, so a second session running against the same project has its own separate digest. Pass `--session <id>` to digest one other than the one you are in; with no argument you always get your own.
- The helper is **read-only**: it touches only the current project's `.claude/` and never deletes or rewrites anything.
- Heuristic flags use loose thresholds to surface candidates; expect some that you'll dismiss after checking context. Missing a flag doesn't mean nothing went wrong — your own recollection is the other half of the analysis.
- `.claude/postmortems.log` is written by the app's "Delete task" action, not by this skill: when a `.claude/maestro-tasks/NNN-*.md` file with a `## Post-Mortem` section is deleted, that section is appended there before the file is removed. It's committed, unlike the ephemeral session log, so it's the one place a problem on a since-deleted ticket is still visible.
