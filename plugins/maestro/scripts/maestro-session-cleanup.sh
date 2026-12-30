#!/usr/bin/env bash
# SessionEnd hook — two responsibilities:
#   1. End ONLY THE ENDING SESSION'S state (`064`): `443`: a final end keeps
#      .claude/maestro_sessions/<session_id>/ and marks it ended (ended.json; its claims released, the
#      app-start sweep deletes it after 7 days), and removes the three pre-`064` flat files
#      (maestro_session.json, maestro_session.log.jsonl, maestro_session_tasks.json) if an older
#      runtime left them. A sibling session's directory is never touched, and with no session id
#      resolvable nothing changes at all. The decision is `endSessionState` in lib/maestro-session.cjs
#      (`077`: a resumable SessionEnd `reason` only logs a line) — the SAME function the project-local
#      .cjs twin calls, so the two cannot disagree about what SessionEnd changes. The source of truth
#      (.claude/maestro.json) and the orchestrator skill are intentionally preserved.
#      `080`: BEFORE ending it, the run is recorded into .claude/maestro-metrics/ (recordSessionRun).
#   2. SWEEP `.claude/channels/` (`036`) — a channel file is no longer flushed at SessionEnd, since
#      a lane the receiving agent hasn't run yet (an abandoned `human review` stop is the routine
#      case) still has to survive it. Sweeping instead retires THIS session's own scope's
#      `.claude/channels/<scope>/.consumed/` outright (`144`: never another session's — the scope
#      is resolved BEFORE step 1 ends the session that names its task) — on a FINAL end
#      only: a resumable `reason` (`159`, the same `077` rule) leaves it to age out like every
#      other scope, so a resumed session can still re-deliver its payloads — and ages out
#      anything past the cap in every scope and in the legacy unscoped layout, via the SAME
#      `sweep()` every other channel operation goes through — see
#      apps/maestro/src/core/handoff-channels.ts.
#   3. `416`: before that sweep, `cleanFinishedScopes` (finished-scopes.ts) removes every finished
#      task's channel folder except its undelivered lane files, whatever the `reason`.
#
# It used to also tear down a per-project ai-tools-manager container, reference-counted across
# live sessions via marker files under /tmp. There is no container: the desktop app
# (apps/maestro) is the UI, and it is a normal application the user opens and closes. What
# survived that removal is exactly the block below — deleting the whole script instead would
# have left ephemeral session state on disk forever, and nothing would have failed loudly.
#
# The project-local twin is maestro-session-cleanup.cjs, which the installer copies into
# <project>/.claude/scripts/. This one runs from the plugin; that one runs from the project. `321`: this
# copy stands down (projectOwnsHook) when that one owns SessionEnd, so the cleanup runs once.

set -euo pipefail

STDIN_DATA=$(cat)

# `179`: every field below is read with python3. Without it each read yields "" and the hook would exit 0
# having removed nothing, silently. Say so (stderr, so the hook output stays clean) and still exit 0.
if ! command -v python3 >/dev/null 2>&1; then
  echo "maestro-session-cleanup: python3 is not installed or not on PATH, so this SessionEnd hook cannot read its input and removed no session state. Install python3." >&2
  exit 0
fi

cwd=$(echo "$STDIN_DATA" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('cwd',''))" 2>/dev/null || echo "")
# `064`: the payload's session_id, empty when absent. An empty string is not a valid session id, so
# resolveSessionId falls through to CLAUDE_CODE_SESSION_ID and then to null — exactly as in the
# .cjs twin, which is why the id is passed through rather than defaulted here.
session_id=$(echo "$STDIN_DATA" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('session_id') or '')" 2>/dev/null || echo "")

# `077`: the payload's SessionEnd `reason`, empty when absent. Passed through verbatim — whether it
# is resumable is `endSessionState`'s call (the same one the .cjs twin makes), never decided here.
reason=$(echo "$STDIN_DATA" | python3 -c "import sys,json; d=json.load(sys.stdin); r=d.get('reason'); print(r if isinstance(r,str) else '')" 2>/dev/null || echo "")

if [[ -n "$cwd" ]]; then
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  node -e '
    const lib = require(process.argv[1]);
    const path = require("path");
    const [, , payloadCwd, sessionId, reason, scriptPath] = process.argv;
    // `321`: stand down like every other plugin hook when the project copy (maestro-session-cleanup.cjs)
    // owns SessionEnd: a Docker worker running the read-only managed copies, or an old-form project install.
    if (lib.projectOwnsHook(scriptPath, payloadCwd, "SessionEnd")) process.exit(0);
    // `202`: the payload cwd may be a subfolder or a task worktree; act on the project root.
    const cwd =
      lib.hookProjectDir(payloadCwd, process.env.CLAUDE_PROJECT_DIR) || lib.enclosingProjectRoot(payloadCwd) || payloadCwd;
    const sid = lib.resolveSessionId(sessionId ? { session_id: sessionId } : null);
    try { lib.recordSessionRun(cwd, sid); } catch {}
    let scope = null;
    try { scope = lib.channelScopeOf(cwd, sid); } catch {}
    try { lib.endSessionState(path.join(cwd, ".claude"), sid, reason || null); } catch {}
    // `416`: the channel folders of finished tasks, the same call as the .cjs twin.
    try { if (typeof lib.cleanFinishedScopes === "function") lib.cleanFinishedScopes(cwd, { self: { id: sid, ending: true, scope } }); } catch {}
    lib.sweep(cwd, { scope, reason: reason || null });
  ' "$script_dir/lib/maestro-session.cjs" "$cwd" "$session_id" "$reason" "$script_dir/$(basename "${BASH_SOURCE[0]}")" 2>/dev/null || true
fi

exit 0
