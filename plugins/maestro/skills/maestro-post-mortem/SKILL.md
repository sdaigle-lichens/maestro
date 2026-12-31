---
name: maestro-post-mortem
description: "Reviews the current Maestro session from its log and offers fixes. Use when the user asks for a post-mortem, retro or session review, what went wrong, or to tighten their setup after a run."
---

# Maestro Post-Mortem

Find what could have gone better in the current Maestro session. The Maestro hooks record an objective timeline of every tool call, subagent dispatch, and handoff to this session's own `.claude/maestro_sessions/<session_id>/log.jsonl`; you also carry the **conversation context** of this session. Couple the two to spot wasted work and bad calls and turn them into concrete fixes.

Read and reason first; change nothing until the user opts in.

## Workflow

**Problems already written in a task file.** When the user asks to review those, skip steps 1 to 4: no digest and no session log are needed. Read the section of that file that lists them (normally `## Post-Mortem`), show the problems, and go to step 5. If the file lists none, say so and stop.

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

5. **Offer to explore fixes (user-run retro only).** When the user asked for `/maestro-post-mortem`, read [`references/explore-fixes.md`](references/explore-fixes.md) now and follow it: it asks which snags to address, checks each fix against earlier decisions and chooses its place before proposing it, and applies only what the user confirms. Never read it in an epic worker's orchestrator Step 5 (see below).

## Inside an epic

A worker of an epic does not run the whole skill and never asks the user: before its done report it runs steps 2 to 4 itself and records each snag with `node .claude/scripts/maestro-epic.cjs post-mortem-add --task <task.md> --description ... --evidence ... [--topic ...] [--priority ...]` (`252`), applying no fix, because its session log is deleted when the session ends. Each `--description` says what went wrong first, then its cost, in one or two fragments, the evidence in `--evidence`. The manager records its own the same way (`post-mortem-add <slug>`) and, when the user asks, lists only the unreviewed items with `post-mortem-review <slug>`, recommends a remedy for each (checked against earlier decisions, as step 5's [`references/explore-fixes.md`](references/explore-fixes.md) does) and records the user's choice with `post-mortem-decide`. Step 5 (`references/explore-fixes.md`) therefore belongs to the manager's review, after the user picks; a fix to skills, rules or settings is made only then.
