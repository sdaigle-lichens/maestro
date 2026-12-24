# 351 probes: both answered (2026-12-24)

Both probes start a real `claude` session, which needs the user's login. A throwaway HOME has no
credentials, so they were not run by the @backend agent. The commands below use a throwaway HOME
anyway and copy in only the login file; run them yourself if you accept that.

## Setup (both probes)

    PH=/tmp/claude-$(id -u)/probe-351-home
    PP=/tmp/claude-$(id -u)/probe-351-project
    mkdir -p "$PH/.claude" "$PP/.claude/agents"
    # Log in once inside this HOME (writes $PH/.claude.json and $PH/.claude/.credentials.json or the
    # keychain entry, depending on the platform):
    HOME="$PH" claude   # then /login, then /exit

Files these probes may write: `$PH/.claude.json`, `$PH/.claude/**` (settings, projects, session
transcripts, credentials), `$PP/.claude/**`. Nothing under the real home.

## Probe 1: is a new .claude/agents file picked up mid-session?

1. `HOME="$PH" claude` from `$PP` (trust the folder).
2. In another terminal, write `$PP/.claude/agents/probe--late.md`:

       ---
       name: probe--late
       description: Probe agent written after session start.
       ---
       Reply with the single word LATE.

3. In the session: "Use the Agent tool with subagent_type probe--late and prompt hi."
4. Record: does it run, or answer that the agent type is not found? Then /agents: is it listed?

Observed (source: the orchestrator session of task 351, 2026-12-24): after the @backend agent's `git mv`
of `.claude/agents/reviewer-cold.md` to `reviewer--cold-review.md`, the running Claude Code session was
told "New agent types are now available: reviewer--cold-review" and "no longer available: reviewer-cold".
So Claude Code picks up a new or renamed `.claude/agents` file mid-session; no new session is needed.
The orchestrator template line added in 351 ("start a new session") is therefore stricter than needed;
it stays as the fallback for a "not found" answer.

## Probe 2: does PreToolUse run before Claude Code's unknown-agent check?

1. Add to `$PP/.claude/settings.json`:

       {"hooks":{"PreToolUse":[{"matcher":"Agent|Task","hooks":[{"type":"command",
         "command":"cat > /tmp/claude-$(id -u)/probe-351-pretool.json; echo '{}'"}]}]}}

2. `HOME="$PH" claude` from `$PP`, then: "Use the Agent tool with subagent_type no-such-agent and prompt hi."
3. Record: does `/tmp/claude-<uid>/probe-351-pretool.json` exist (hook ran first) or not (Claude Code
   refused before PreToolUse)?

Consequence: if the hook does not run first, maestro-agent-step-guard.js never sees a missing
generated agent, and only Claude Code's own "not found" answer plus the SKILL.md line cover it. The
guard is still useful for a file deleted after session start (Claude Code still lists the type).

## Results

- Probe 1: answered yes, observed in the 351 orchestrator session (2026-12-24), not by running the steps above.
- Probe 2: answered yes, run by the user (2026-12-24, Claude Code 2.1.358, headless `-p`, throwaway HOME).
  A PreToolUse hook on `Agent|Task` saw `no-such-agent` once, and Claude Code then answered "Agent type
  'no-such-agent' not found". The control (`general-purpose`) was seen once and ran. So PreToolUse runs
  before the unknown-agent check, and maestro-agent-step-guard.js can see a missing generated agent.
  Not tested: a hook that denies (the probe's hook only logged).

## Probe 2 result (run by the user, relayed by the epic manager, 2026-12-24)

PreToolUse runs **before** Claude Code's unknown-agent check (Claude Code 2.1.358, headless).
- The hook saw the `no-such-agent` dispatch once. Claude Code then answered "Agent type 'no-such-agent' not found".
- The general-purpose control dispatch was also seen by the hook.

So the step guard does see a dispatch of a missing generated agent.

**Not tested:** a hook that denies. The template's "start a new session" line stays as the fallback.
