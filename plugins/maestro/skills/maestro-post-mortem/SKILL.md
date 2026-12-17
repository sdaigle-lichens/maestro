---
name: maestro-post-mortem
description: "Runs a retrospective on the current Maestro session from its session log and this session's context, flagging what could have gone better, then offers fixes. Use when the user asks for a post-mortem, retro or session review, what went wrong or could have gone better, or to tighten their Maestro setup after a run."
---

# Maestro Post-Mortem

Find what could have gone better in the current Maestro session. The Maestro hooks record an objective timeline of every tool call, subagent dispatch, and handoff to this session's own `.claude/maestro_sessions/<session_id>/log.jsonl`; you also carry the **conversation context** of this session. Couple the two to spot wasted work and bad calls and turn them into concrete fixes.

Read and reason first; change nothing until the user opts in.

## Workflow

1. **Check for prior art.** If a Post-Mortem section and/or a `postmortems.log` excerpt were injected as context above, use them in step 4: for any snag that matches one, say so and note what (if anything) was already tried. Don't re-propose a fix that was already tried and didn't hold. If nothing was injected, there's no prior art.

2. **Generate the digest.** The log embeds full subagent input/output, so don't read it raw; run the helper, which condenses it:

   ```bash
   node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-post-mortem.js" .
   ```

   It digests **the session you are in** by default. If it reports **no session log found**, tell the user the post-mortem must run **during an active Maestro session** (or on a stopped one whose log still exists, see below), since the log is wiped at `SessionEnd`, then stop.

   To digest a **stopped session** whose log still exists (it was not ended cleanly; for example a stopped Docker worker's task worktree), pass that worktree's project path and the session id: `node "${CLAUDE_SKILL_DIR}/../../scripts/maestro-post-mortem.js" <worktree-path> --session <id>`. The path need not be the current project. If instead the helper **lists the available sessions**, it could not tell which session it was invoked from; show the user the list and re-run with `--session <id>` once they pick one. (`--json` gives parseable output.)

3. **Couple the digest with this session's context.** The digest is the objective record (what ran, how often, which handoffs returned what). Your context supplies what the log can't: _why_ you did something, which errors were real vs. spurious, dead ends, and assumptions that turned out wrong. Read the digest's flags as **leads, not verdicts**: confirm or dismiss each against what actually happened. Its heuristic flags use loose thresholds, so expect to dismiss some; a missing flag doesn't mean nothing went wrong.

4. **Produce the post-mortem.** Write a tight, impact-ranked list of snags. Useful categories:
   - **Redundant work** — files read or edited more than needed (the digest's repeated-read / edit-churn flags; keep only the genuinely avoidable ones).
   - **False or flaky checks** — typecheck/test/lint runs (listed in the digest) that errored on non-issues, or errored then passed unchanged. Cross-check against what you saw.
   - **Questionable decisions / assumptions** — choices that cost time or headed the wrong way; assumptions that later proved false.
   - **Handoff issues** — `no-return` or `unknown` handoffs, runs the digest lists under Problems with a judged issue (`missing HANDOFF`, `contradiction`, `blocked`, `unrouted`, `missing_payload`), condition reroutes, or dispatch inputs that were under- or mis-scoped so a subagent worked off the wrong brief.

   For each snag give: **what happened**, **evidence** (a digest line or a moment from context), and **why it was suboptimal**. A snag matching step 1's prior art (a `## Post-Mortem` bullet on the active task or a `postmortems.log` entry) says so instead of being presented as new.

5. **Offer to explore fixes.** Ask the user which snags they want to address; don't fix unprompted. For each one they pick, **check the fix before proposing it**: a fix drawn from the digest alone can undo a deliberate choice or add something that already exists.
   - Read the skill that covers the affected area (under `.claude/skills`), and search the earlier task files (under `.claude/maestro-tasks`) and the project's docs for the behaviour. If an earlier task or a skill documents a deliberate opposite choice, say so and propose finding out why the existing fix did not hold instead of reversing that decision.
   - Ask whether the project's own skills or the runtime already handle the behaviour the fix would add. If so, drop the proposal and report it as "already covered by <skill>".
   - If the project has no skill for the area, mark the proposal "unchecked" rather than presenting it as verified.

   Then pick a concrete remediation mapped to the right Maestro lever and **apply it once they confirm**. If the snag matches a bullet in the active task's `## Post-Mortem` section, also update that bullet's `Fix:` line in place to describe what you applied, so a later run (or `postmortems.log`, once the ticket is deleted) shows whether the fix held.
   - tighten a subagent's prompt, or its handoff payload template at `.claude/handoffs/<sender>/<receiver>.md`
     (the project's own copy — editing it detaches it from the global default, which is what you want here)
   - add or adjust a skill/rule mapping — edit it on the Maestro desktop app's canvas (`apps/maestro`, which renders and applies on save), or hand-edit `.claude/maestro.json` and run `/maestro-update`
   - make a skill agents *should* be using actually usable: give it proper frontmatter (`name` + a `description` that names the files/logic it covers); a skill with no/weak description never gets loaded, so the agent reverse-engineers from source instead
   - retune where a skill lives: move it between an instance's `loaded_skills` (auto-load up front) and `referenced_skills` (load on demand) in `.claude/maestro.json` (then `/maestro-update`) when it was loaded too eagerly (context tax on unrelated tasks) or not eagerly enough (agent dove into source first)
   - adjust the orchestrator's prose in `.claude/skills/maestro/SKILL.md`
   - fix a workflow edge or a condition label that misrouted a handoff
   - wrong or missing workflow (none matched the request, or the matched one has the wrong steps/routing for this kind of work): run `/create-workflow` to add one, or `/update-workflow` to change an existing one
   - or a plain process fix (e.g. "read the file once and reuse it", "run the typecheck only after the edit batch")

   Leave snags the user doesn't pick at the proposal stage.

## Inside an epic

A worker of an epic does not run the whole skill and never asks the user: before its done report it runs steps 2 to 4 itself and records each snag with `node .claude/scripts/maestro-epic.cjs post-mortem-add --task <task.md> --description ... --evidence ... [--topic ...] [--priority ...]` (`252`), applying no fix, because its session log is deleted when the session ends. The manager records its own the same way (`post-mortem-add <slug>`) and, when the user asks, lists only the unreviewed items with `post-mortem-review <slug>`, recommends a remedy for each (checked against earlier decisions, step 5) and records the user's choice with `post-mortem-decide`. Step 5 therefore belongs to the manager's review, after the user picks; a fix to skills, rules or settings is made only then.

## Notes

- The session log is **ephemeral and gitignored**: the whole `.claude/maestro_sessions/<session_id>/` directory is deleted at `SessionEnd`. Run this mid-session, while the evidence still exists.
- **Each Claude Code session has its own log**, so another session on the same project has its own digest. With no argument you always get your own; `--session <id>` picks another.
- The helper is **read-only**: it touches only the current project's `.claude/` and never deletes or rewrites anything.
- `.claude/postmortems.log` is written by the app's "Delete task" action, not by this skill: when a `.claude/maestro-tasks/NNN-*.md` file with a `## Post-Mortem` section is deleted, that section is appended there first. It's committed, unlike the session log, so it's the one place a problem on a since-deleted ticket is still visible.
