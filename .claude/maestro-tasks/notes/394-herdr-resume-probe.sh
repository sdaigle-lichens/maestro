#!/usr/bin/env bash
# Task 394 probe, run 4. Runs 1-3 settled: herdr stores a resume command given with "pane report-agent" and runs it on
# restore, channel flag included (A, G); release-agent drops it (F); report-agent with a command after herdr's own
# Claude hook is refused with resume_not_accepted (E). This run asks only:
#   1. With herdr's hook first (the normal order), does a report-agent WITHOUT a command, then the same call WITH it,
#      make the command stick? One pane per state:
#        H  hook, then report-agent --state unknown (no command), then report-agent --state unknown with the command
#        I  the same with --state idle in both calls
#      Then one restart: RUN, and the flag.
#   2. Does a held pane still follow herdr's own status detection when a real claude runs in it?
#        K  hook only, no command. After the restart herdr restores K as "claude --resume <id>". The probe records K's
#           status, applies question 1's order with --state unknown, then reads the status for about 10 s:
#           back to idle = detection still works; stays unknown = FROZEN.
#   3. Only if K is FROZEN: the help text of herdr's pane commands, searched for a documented way to give the pane back.
#      It calls none of them and never reports under herdr's own source.
#
# Run it on the HOST, from any folder, in a plain terminal (inside or outside herdr):
#   bash <task-394 worktree>/.claude/maestro-tasks/notes/394-herdr-resume-probe.sh 2>&1 | tee <log path>
#
# Safety (.claude/rules/probes-use-throwaway-home.md):
#   - HOME, XDG_*, CLAUDE_CONFIG_DIR and TMPDIR point into a fresh folder under /tmp/claude-<uid>/ (its physical path);
#     every HERDR_* variable inherited from a live herdr pane is removed, so nothing here names the live server, socket
#     or panes.
#   - Gate 1: before starting anything it asks herdr, with that environment, whether a server is running. If one is,
#     the client would reach a server that is not ours: the probe STOPS without changing anything.
#   - Gate 2: after starting its own server ("herdr server", headless), the socket must live under the throwaway HOME
#     and every pane herdr lists must have its cwd there. Otherwise it STOPS. The same check runs again before every
#     "herdr server stop" and after the restart.
#   - The probe never starts claude itself and needs no login. herdr does start one: after the restart it restores
#     pane K's Claude session by running "claude --resume <id>" from your PATH, inside the throwaway HOME. That claude
#     is not logged in, stops at its first-run theme screen, and is sent nothing. The probe runs herdr's hook commands
#     by hand with fake SessionStart events (the hook needs python3).
#   - On any exit (success, failure, Ctrl+C) it stops the server it started, anything still running from the throwaway
#     folder or with K's per-run session id, and deletes the throwaway HOME. KEEP_PROBE_HOME=1 keeps the folder.
#   - About a minute in total: each wait ends as soon as what it waits for has happened.
set -u

UIDN="$(id -u)"
ROOT_LOGICAL="/tmp/claude-$UIDN"
mkdir -p "$ROOT_LOGICAL" && chmod 700 "$ROOT_LOGICAL"
# Physical path: on macOS /tmp is a symlink to /private/tmp, and herdr reports the real path of its socket and pane
# folders. Every path below derives from this one, so the gates, pkill and rm all see the same form.
ROOT="$(cd "$ROOT_LOGICAL" && pwd -P)" || { echo "PROBE: cannot resolve $ROOT_LOGICAL"; exit 1; }
case "$ROOT" in /*/claude-"$UIDN") ;; *) echo "PROBE: unexpected root $ROOT"; exit 1 ;; esac
PROBE="$(mktemp -d "$ROOT/herdr-probe.XXXXXX")" || { echo "PROBE: cannot make a folder under $ROOT"; exit 1; }
PROBE="$(cd "$PROBE" && pwd -P)" || exit 1
# The /tmp form of the same folder, accepted by gate 2 in case herdr reports a path as it was given.
PROBE_LOGICAL="$ROOT_LOGICAL/${PROBE##*/}"
case "$PROBE" in "$ROOT"/herdr-probe.*) ;; *) echo "PROBE: unexpected folder $PROBE"; exit 1 ;; esac
WORK="$PROBE/work"
BIN="$PROBE/bin"
MARKS="$PROBE/marks"
TOKEN="MAESTRO_PROBE_394_$$"
mkdir -p "$WORK" "$BIN" "$MARKS" "$PROBE/.config" "$PROBE/.local/share" "$PROBE/.local/state" "$PROBE/.cache" "$PROBE/run" "$PROBE/tmp"
chmod 700 "$PROBE/run"

REAL_PATH="$PATH"
HERDR_BIN="$(command -v herdr || true)"
NODE_BIN="$(command -v node || true)"
PY_BIN="$(command -v python3 || true)"
SERVER_PID=""
SID_K=""   # pane K's session id, made per run: herdr restores it as "claude --resume <id>", which cleanup also matches

cleanup() {
  local rc=$?
  echo
  echo "=== cleanup"
  if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; fi
  # Anything still running from the throwaway folder (our server, a restored stand-in) or with pane K's per-run session
  # id (the claude herdr restored there). Both strings are unique to this run.
  for pat in "$PROBE" ${SID_K:+"$SID_K"}; do
    if command -v pkill >/dev/null 2>&1; then pkill -f "$pat" >/dev/null 2>&1 || true
    elif [ -d /proc ]; then # no pkill (some Linux images): the same match by hand, never our own shell
      for p in /proc/[0-9]*; do
        [ "${p#/proc/}" = "$$" ] && continue
        case "$(tr '\0' ' ' <"$p/cmdline" 2>/dev/null)" in *"$pat"*) kill "${p#/proc/}" 2>/dev/null || true ;; esac
      done
    fi
  done
  sleep 1
  if command -v pgrep >/dev/null 2>&1; then
    for pat in "$PROBE" ${SID_K:+"$SID_K"}; do
      pgrep -f "$pat" >/dev/null 2>&1 || continue
      echo "still running ($pat), killing with -9:"; pgrep -fl "$pat" || true
      pkill -9 -f "$pat" >/dev/null 2>&1 || true
    done
  fi
  if [ "${KEEP_PROBE_HOME:-}" = "1" ]; then
    echo "kept $PROBE (KEEP_PROBE_HOME=1); remove it with: rm -rf '$PROBE'"
  else
    case "$PROBE" in "$ROOT"/herdr-probe.*) rm -rf "$PROBE" && echo "removed $PROBE" ;; esac
  fi
  echo "exit $rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# The probe environment: nothing from the user's home or a live herdr pane. The probe's bin folder comes first on
# PATH so the stand-in resume command is found by a plain name, as herdr requires.
for v in $(env | sed -n 's/^\(HERDR_[A-Za-z0-9_]*\)=.*/\1/p'); do unset "$v"; done
unset TMUX TMUX_PANE CLAUDECODE CLAUDE_CODE_SESSION_ID CLAUDE_PROJECT_DIR
export HOME="$PROBE"
export XDG_CONFIG_HOME="$PROBE/.config" XDG_DATA_HOME="$PROBE/.local/share" XDG_STATE_HOME="$PROBE/.local/state"
export XDG_CACHE_HOME="$PROBE/.cache" XDG_RUNTIME_DIR="$PROBE/run"
export CLAUDE_CONFIG_DIR="$PROBE/.claude"
export TMPDIR="$PROBE/tmp"   # herdr's hook makes its temp file under TMPDIR
export PATH="$BIN:$REAL_PATH"
cd "$WORK" || exit 1

# The stand-in resume command: a plain name on PATH (herdr refuses a path, an empty argv, apostrophes and control
# characters). It records the argv it was started with, one file per run, then waits like a session would.
cat >"$BIN/maestro-probe-resume" <<EOF
#!/bin/sh
printf '%s\n' "\$@" > "$MARKS/run.\$\$"
# perl, not sleep: the probe folder stays in its command line, so cleanup (pkill -f) finds a restored one.
exec perl -e "sleep 3600" "$PROBE"
EOF
chmod +x "$BIN/maestro-probe-resume"
resume_argv() { # $1 = case letter
  printf '%s\n' maestro-probe-resume claude --resume "probe-session-$1" --dangerously-load-development-channels "plugin:maestro@$TOKEN-$1"
}

# Every herdr call goes through this: prints the command, its output and exit code, and never hangs past 20 s.
LAST_OUT=""
LAST_RC=0
h() {
  echo "\$ herdr $*"
  LAST_OUT="$(perl -e 'alarm shift; exec @ARGV' 20 "$HERDR_BIN" "$@" 2>&1)"
  LAST_RC=$?
  [ -n "$LAST_OUT" ] && printf '%s\n' "$LAST_OUT"
  echo "[exit $LAST_RC]"
  return $LAST_RC
}
section() { echo; echo "=== $*"; }
stop_probe() { echo; echo "PROBE STOPPED: $*"; echo "Nothing was changed outside $PROBE."; exit 2; }
one_line() { printf '%s' "$1" | tr '\n' ' ' | cut -c1-400; }
# EVIDENCE line for a report: accepted, or refused with herdr's own message.
report_evidence() { # $1 = label
  if [ "$LAST_RC" -eq 0 ]; then echo "EVIDENCE[$1]: ACCEPTED (exit 0)"
  else echo "EVIDENCE[$1]: REFUSED (exit $LAST_RC): $(one_line "$LAST_OUT")"; fi
}

section "environment"
echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)  uname: $(uname -srm)"
echo "throwaway HOME: $HOME (the /tmp form: $PROBE_LOGICAL)"
[ -n "$HERDR_BIN" ] || stop_probe "herdr is not on PATH"
[ -n "$PY_BIN" ] || stop_probe "python3 is not on PATH (herdr's hook and the probe's session id need it)"
echo "herdr binary: $HERDR_BIN"
h --version
echo "claude on PATH (herdr restores pane K with it): $(command -v claude || echo 'NONE: question 2 will be INCONCLUSIVE')"

section "help text for the commands used (read only)"
h pane report-agent --help
h pane get --help

section "safety gate 1: is a server reachable BEFORE we start ours?"
h status server
case "$LAST_OUT" in
  *"status: running"*) stop_probe "herdr reports a running server with the throwaway HOME, so it would reach a server that is not ours" ;;
esac

# Gate 2, also run before every stop: our socket, our panes only.
SOCK=""
assert_ours() { # $1 = when
  h status server
  case "$LAST_OUT" in *"status: running"*) ;; *) stop_probe "($1) our server is not running" ;; esac
  SOCK="$(printf '%s\n' "$LAST_OUT" | sed -n 's/^socket: *//p' | head -1)"
  case "$SOCK" in
    "$PROBE"/*|"$PROBE_LOGICAL"/*) ;;
    *) stop_probe "($1) the server's socket ($SOCK) is not under the throwaway HOME" ;;
  esac
  h pane list
  local foreign
  foreign="$(printf '%s' "$LAST_OUT" | grep -o '"cwd": *"[^"]*"' | sed 's/^"cwd": *"//; s/"$//' \
    | grep -v -F -e "$PROBE/" -e "$PROBE_LOGICAL/" | grep -v -x -F -e "$PROBE" -e "$PROBE_LOGICAL" || true)"
  [ -z "$foreign" ] || stop_probe "($1) herdr lists panes outside the throwaway HOME (cwd: $foreign): this is not our server"
  echo "OK ($1): socket $SOCK and every pane are under $PROBE"
}

start_server() { # $1 = log name
  if ! "$HERDR_BIN" --help 2>&1 | grep -q -E 'herdr server +Run as headless server'; then
    stop_probe "this herdr's --help has no 'herdr server  Run as headless server' line, so the probe cannot start a private headless server"
  fi
  echo "\$ herdr server   (background, headless, in $WORK; log $PROBE/$1)"
  ( exec "$HERDR_BIN" server >"$PROBE/$1" 2>&1 ) &
  SERVER_PID=$!
  for _ in $(seq 1 40); do
    sleep 0.5
    if perl -e 'alarm 5; exec @ARGV' "$HERDR_BIN" status server 2>&1 | grep -q 'status: running'; then return 0; fi
    kill -0 "$SERVER_PID" 2>/dev/null || break
  done
  echo "--- $1"; cat "$PROBE/$1" 2>/dev/null | tail -40
  stop_probe "our headless server did not report running"
}

stop_server() {
  assert_ours "before stop"
  h server stop
  # Bounded: a stop that returns before the server exits must not hang the probe.
  for _ in $(seq 1 20); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 0.5; done
  if kill -0 "$SERVER_PID" 2>/dev/null; then echo "server $SERVER_PID still up after 10 s: kill"; kill "$SERVER_PID" 2>/dev/null; sleep 1; fi
  wait "$SERVER_PID" 2>/dev/null
  SERVER_PID=""
}

section "start our own herdr server"
start_server server.log
section "safety gate 2: the server is ours"
assert_ours "after start"
find "$PROBE/.config" "$PROBE/.local" -maxdepth 4 -type f 2>/dev/null | sed 's/^/state file: /'

section "panes for the probe"
pane_id_in() { printf '%s' "$1" | grep -o -E 'w[A-Za-z0-9]+:p[A-Za-z0-9]+' | head -1; }
WS=""
new_pane() { # $1 = label; prints nothing, sets NEW_PANE
  NEW_PANE=""
  if [ -n "$WS" ]; then h tab create --workspace "$WS" --cwd "$WORK" --label "$1" --no-focus; NEW_PANE="$(pane_id_in "$LAST_OUT")"; fi
  if [ -z "$NEW_PANE" ]; then h tab create --cwd "$WORK" --label "$1" --no-focus; NEW_PANE="$(pane_id_in "$LAST_OUT")"; fi
  if [ -z "$NEW_PANE" ] && [ -z "$WS" ]; then h workspace create --cwd "$WORK" --label "probe-394"; NEW_PANE="$(pane_id_in "$LAST_OUT")"; fi
  if [ -z "$NEW_PANE" ] && [ -z "$WS" ]; then h workspace create --cwd "$WORK"; NEW_PANE="$(pane_id_in "$LAST_OUT")"; fi
  [ -n "$NEW_PANE" ] && [ -z "$WS" ] && WS="${NEW_PANE%%:*}"
  return 0
}
new_pane probe-H; PANE_H="$NEW_PANE"
new_pane probe-I; PANE_I="$NEW_PANE"
new_pane probe-K; PANE_K="$NEW_PANE"
echo "panes: H=$PANE_H I=$PANE_I K=$PANE_K (workspace $WS)"
[ -n "$PANE_H" ] || { h pane list; stop_probe "no pane could be created; the tab/workspace create output above shows why"; }
for v in PANE_I PANE_K; do [ -n "${!v}" ] || stop_probe "no separate pane for $v"; done
[ "$PANE_H" != "$PANE_I" ] && [ "$PANE_H" != "$PANE_K" ] && [ "$PANE_I" != "$PANE_K" ] || stop_probe "two cases got the same pane"
assert_ours "after creating panes"

FLAGS="$PROBE/flags"; mkdir -p "$FLAGS"
# herdr's files that mention a case's token, outside the probe's own folders and logs.
disk_hits() { # $1 = case letter
  grep -r -l -- "$TOKEN-$1" "$PROBE" 2>/dev/null | grep -v -E "^$PROBE/(marks|bin|work|flags)/|\.log$|/hook-commands\.txt$" || true
}
status_of() { printf '%s' "$1" | grep -o '"agent_status": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/'; }
agent_of() { printf '%s' "$1" | grep -o '"agent": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/'; }
pane_state() { # $1 = label, $2 = pane: one EVIDENCE line with agent, agent_status and the session source
  h pane get "$2"
  echo "EVIDENCE[$1]: agent=$(agent_of "$LAST_OUT") agent_status=$(status_of "$LAST_OUT") session source=$(printf '%s' "$LAST_OUT" | grep -o '"source": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/')"
}

section "herdr's own Claude Code integration, installed into the throwaway HOME"
# herdr refuses the install when the Claude config folder does not exist ("claude directory not found at
# <home>/.claude. install claude code first"), so make it first. It is inside the throwaway HOME.
mkdir -p "$CLAUDE_CONFIG_DIR"
h integration install claude
[ "$LAST_RC" -eq 0 ] || stop_probe "herdr integration install claude failed (exit $LAST_RC): $(one_line "$LAST_OUT")"
SETTINGS=""
for f in "$CLAUDE_CONFIG_DIR/settings.json" "$PROBE/.claude/settings.json"; do [ -f "$f" ] && { SETTINGS="$f"; break; }; done
[ -n "$SETTINGS" ] || stop_probe "the install reported success but wrote no Claude settings.json under $PROBE"
echo "--- $SETTINGS"; cat "$SETTINGS"; echo
HOOKS="$PROBE/hook-commands.txt"
: >"$HOOKS"
# Every command hook in the throwaway settings is herdr's: the file did not exist before the install.
if [ -n "$NODE_BIN" ]; then
  "$NODE_BIN" -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const [ev, groups] of Object.entries(s.hooks || {}))
      for (const g of groups || []) for (const x of g.hooks || [])
        if (x.type === "command") console.log(ev + "\t" + x.command);
  ' "$SETTINGS" >"$HOOKS" 2>/dev/null || true
elif [ -n "$PY_BIN" ]; then
  "$PY_BIN" -c '
import json, sys
s = json.load(open(sys.argv[1]))
for ev, groups in (s.get("hooks") or {}).items():
    for g in groups or []:
        for x in g.get("hooks") or []:
            if x.get("type") == "command": print(ev + "\t" + x["command"])
' "$SETTINGS" >"$HOOKS" 2>/dev/null || true
fi
echo "herdr hook commands (event<TAB>command):"; cat "$HOOKS"
[ -s "$HOOKS" ] || stop_probe "no hook command found in $SETTINGS (or neither node nor python3 could read it)"
grep -q "^SessionStart$(printf '\t')" "$HOOKS" || stop_probe "herdr registered no SessionStart hook"
# The hook scripts the commands name, and which report form they use. The real hook (integration version 11)
# talks to the socket itself with JSON method "pane.report_agent_session"; a CLI hook would say report-agent-session.
HOOK_FILES="$(sed -e 's#${HOME}#'"$PROBE"'#g' -e 's#\$HOME#'"$PROBE"'#g' -e 's#~/#'"$PROBE"'/#g' "$HOOKS" 2>/dev/null \
  | grep -o -E "$PROBE/[^ \"']+" | sort -u)"
for f in $HOOK_FILES; do [ -f "$f" ] && { echo "--- hook file $f"; cat "$f"; }; done
FORMS=""
for f in $HOOK_FILES "$HOOKS"; do [ -f "$f" ] || continue
  grep -q -E 'report-agent-session|report_agent_session' "$f" && FORMS="$FORMS session-form"
  grep -q -E 'report-agent([^-]|$)|report_agent([^_]|$)' "$f" && FORMS="$FORMS state-form"
  grep -q -E 'release-agent|release_agent' "$f" && FORMS="$FORMS release"
done
echo "EVIDENCE[hook-form]: herdr's Claude hook uses:${FORMS:- (none found in the hook text)}"
echo "EVIDENCE[hook-events]: herdr's Claude hook is registered for: $(cut -f1 "$HOOKS" | sort -u | tr '\n' ' ')"
grep -q -E 'python3' $HOOK_FILES "$HOOKS" 2>/dev/null && { [ -n "$PY_BIN" ] || stop_probe "herdr's hook needs python3, which is not on PATH"; }
# The hook's source: "--source X" (CLI) or source = "X" / "source": "X" (script).
HOOK_SOURCE="$(cat $HOOK_FILES "$HOOKS" 2>/dev/null | grep -o -E -- "--source[ =]+[\"']?[A-Za-z0-9_.:-]+|(^|[^A-Za-z_])\"?source\"?[[:space:]]*[:=][[:space:]]*[\"'][A-Za-z0-9_.:-]+[\"']" \
  | head -1 | sed -E "s/.*(--source[ =]+|source\"?[[:space:]]*[:=][[:space:]]*)[\"']?//; s/[\"']$//")"
[ -n "$HOOK_SOURCE" ] || stop_probe "could not read the hook's source name from its text"
echo "EVIDENCE[hook-source]: $HOOK_SOURCE"

run_hook() { # $1 = event, $2 = pane, $3 = session id; runs every hook command for the event, as claude would
  local ev="$1" pane="$2" sid="$3" e cmd payload n=0
  payload="{\"hook_event_name\":\"$ev\",\"session_id\":\"$sid\",\"cwd\":\"$WORK\",\"source\":\"startup\",\"transcript_path\":\"$PROBE/t-$sid.jsonl\"}"
  while IFS="$(printf '\t')" read -r e cmd; do
    [ "$e" = "$ev" ] || continue
    n=$((n + 1))
    echo "\$ [$ev hook, pane $pane] $cmd"
    printf '%s' "$payload" | HERDR_ENV=1 HERDR_PANE_ID="$pane" HERDR_SOCKET_PATH="$SOCK" \
      perl -e 'alarm 20; exec @ARGV' /bin/sh -c "$cmd" 2>&1
    echo "[exit $?]  (herdr's hook exits 0 even when its report fails; see the next line)"
  done <"$HOOKS"
  [ "$n" -gt 0 ] || echo "(no $ev hook registered: skipped)"
}
# Fire herdr's hook as a Claude start would, then prove the report landed: pane get shows what it sent. The hook
# sends the same session id Maestro reports (as a real start would), so in A and B the id alone proves nothing: the
# transcript path it sends ($PROBE/t-<id>.jsonl) is the hook's own.
hook_start() { # $1 = label, $2 = pane, $3 = session id, $4 = "fresh" when no report set that id before
  run_hook SessionStart "$2" "$3"
  h pane get "$2"
  if printf '%s' "$LAST_OUT" | grep -q -F "t-$3.jsonl"; then
    echo "EVIDENCE[$1 hook landed]: YES, pane get shows the transcript path the hook sent (session id $3)"
  elif printf '%s' "$LAST_OUT" | grep -q -F "$3" && [ "${4:-}" = fresh ]; then
    echo "EVIDENCE[$1 hook landed]: YES, pane get shows session id $3, which only the hook sent"
  elif printf '%s' "$LAST_OUT" | grep -q -F "$3"; then
    echo "EVIDENCE[$1 hook landed]: UNSURE, pane get shows session id $3, but an earlier report set the same id"
  else
    echo "EVIDENCE[$1 hook landed]: NO, pane get does not show session id $3 (the hook's report did not land)"
  fi
}
now_ns() { "$PY_BIN" -c 'import time; print(time.time_ns())' 2>/dev/null || echo "$(date +%s)000000000"; }

# Question 1's order: report-agent without a command, then the same call with it. Sets HOLD_OK=1 when the second call
# is accepted. $1 = label, $2 = pane, $3 = state, $4 = session id, $5 = case letter (for the command's token)
hold_then_command() {
  HOLD_OK=0
  h pane report-agent "$2" --source maestro-probe --agent claude --state "$3" --agent-session-id "$4"
  report_evidence "$1 report-agent --state $3, no command"
  h pane report-agent "$2" --source maestro-probe --agent claude --state "$3" --agent-session-id "$4" -- $(resume_argv "$5")
  report_evidence "$1 report-agent --state $3, with the command"
  [ "$LAST_RC" -eq 0 ] && HOLD_OK=1
  pane_state "$1 pane after both calls" "$2"
}

SID_H="11111111-2222-4333-8444-555555555501"
SID_I="11111111-2222-4333-8444-555555555502"
# K's id is new each run, so cleanup can find the claude herdr restores with it and nothing else.
SID_K="$("$PY_BIN" -c 'import uuid; print(uuid.uuid4())')"
case "$SID_K" in ????????-????-????-????-????????????) ;; *) stop_probe "could not make a session id for K" ;; esac

section "question 1, case H: herdr's hook, then report-agent --state unknown without, then with the command"
hook_start H "$PANE_H" "$SID_H" fresh
hold_then_command H "$PANE_H" unknown "$SID_H" H
H_OK=$HOLD_OK

section "question 1, case I: the same with --state idle"
hook_start I "$PANE_I" "$SID_I" fresh
hold_then_command I "$PANE_I" idle "$SID_I" I
I_OK=$HOLD_OK

section "question 2, case K: herdr's hook only (herdr restores it as a real claude), nothing else before the restart"
hook_start K "$PANE_K" "$SID_K" fresh
pane_state "K before the restart" "$PANE_K"

section "restart our server once"
EXPECT=$((H_OK + I_OK))
rm -f "$MARKS"/run.*
stop_server
for c in H I; do
  hits="$(disk_hits "$c")"
  if [ -n "$hits" ]; then echo "EVIDENCE[$c on disk after stop]: STORED in $(one_line "$hits")"
  else echo "EVIDENCE[$c on disk after stop]: NOT stored"; fi
done
start_server server2.log
assert_ours "after restore"
# Done when the stand-ins whose command was accepted have run and K shows herdr's claude detection.
echo "waiting up to 20 s for $EXPECT stand-in(s) to run and for K to show agent claude, status idle"
K_READY=0
for _ in $(seq 1 20); do
  sleep 1
  out="$(perl -e 'alarm 5; exec @ARGV' "$HERDR_BIN" pane get "$PANE_K" 2>&1)"
  [ "$(agent_of "$out")" = claude ] && [ "$(status_of "$out")" = idle ] && K_READY=1
  [ "$(ls "$MARKS" 2>/dev/null | wc -l)" -ge "$EXPECT" ] && [ "$K_READY" = 1 ] && break
done
for c in H I; do
  hit="$(grep -l -- "$TOKEN-$c" "$MARKS"/run.* 2>/dev/null | head -1)"
  if [ -n "$hit" ]; then
    echo "EVIDENCE[$c restore]: RUN on restore, argv: $(one_line "$(cat "$hit")")"
    if grep -q -- "--dangerously-load-development-channels" "$hit"; then echo "EVIDENCE[$c restore]: the channel flag SURVIVED"
    else echo "EVIDENCE[$c restore]: the channel flag was LOST"; fi
  else
    echo "EVIDENCE[$c restore]: NOT run"
  fi
done
h pane read "$PANE_K"
pane_state "K after the restart, nobody holding it" "$PANE_K"

section "question 2: hold K with question 1's order (--state unknown), then read its status for about 10 s"
K_VERDICT="INCONCLUSIVE"
if [ "$K_READY" != 1 ]; then
  echo "EVIDENCE[K detection]: INCONCLUSIVE: K never showed agent claude with status idle after the restore (see pane read"
  echo "  above), so there is no detected status to come back to."
fi
hold_then_command K "$PANE_K" unknown "$SID_K" K
K_HOLD_OK=$HOLD_OK
STATUSES=""
for n in 1 2 3 4 5; do
  sleep 2
  h pane get "$PANE_K"
  s="$(status_of "$LAST_OUT")"
  STATUSES="$STATUSES $s"
  echo "EVIDENCE[K status read $n, about $((n * 2)) s after the hold]: $s"
  # Stop once the answer is known: idle means herdr's detection took the status back.
  [ "$s" = idle ] && break
done
if [ "$K_READY" = 1 ]; then
  case "$STATUSES" in
    *idle*) K_VERDICT="WORKS"; echo "EVIDENCE[K detection]: WORKS: the held pane went back to idle (reads:$STATUSES)" ;;
    *) if [ -z "$(printf '%s' "$STATUSES" | tr -d ' unkow')" ]; then K_VERDICT="FROZEN"
         echo "EVIDENCE[K detection]: FROZEN: the held pane stayed unknown for about 10 s (reads:$STATUSES)"
       else echo "EVIDENCE[K detection]: OTHER (reads:$STATUSES)"; fi ;;
  esac
fi

if [ "$K_VERDICT" = FROZEN ]; then
  section "question 3 (K is FROZEN): does herdr's help name a way to give the pane back that keeps the command?"
  echo "(help only; nothing below is called, and nothing reports under $HOOK_SOURCE)"
  h pane --help
  h pane release-agent --help
  h pane report-agent-session --help
  lines="$(for a in "" report-agent release-agent report-agent-session; do "$HERDR_BIN" pane $a --help 2>&1; done \
    | grep -i -E 'hold|held|detect|release|give back|hand back|automatic|resume' | sort -u)"
  echo "EVIDENCE[q3 help lines about holding, detection, release or resume]:"
  printf '%s\n' "${lines:-(none)}" | sed 's/^/  /'
fi

section "stop our server: is K's command stored after the hold on a real claude?"
stop_server
hits="$(disk_hits K)"
if [ -n "$hits" ]; then echo "EVIDENCE[K on disk after the final stop]: STORED in $(one_line "$hits")"
else echo "EVIDENCE[K on disk after the final stop]: NOT stored"; fi
for f in server.log server2.log; do [ -f "$PROBE/$f" ] && { echo "--- $f (tail)"; tail -20 "$PROBE/$f"; }; done

section "summary"
echo "Read the EVIDENCE lines above:"
echo "  'hook landed' YES                      => herdr's own hook reached our server first, as in a real start"
echo "  H/I 'with the command' ACCEPTED        => question 1's order makes the command stick after the hook"
echo "  H/I restore RUN, flag SURVIVED         => and a restart brings the session back with the flag"
echo "  K detection WORKS                      => a held pane (--state unknown) still follows herdr's detection"
echo "  K detection FROZEN                     => holding freezes the status; question 3's help lines follow"
echo "  K 'with the command' ACCEPTED, STORED  => the same order works against a real claude's herdr session"
echo "  INCONCLUSIVE                           => not settled by this run; never read it as 'not supported'"
echo "RESULT: H=$([ "$H_OK" = 1 ] && echo accepted || echo refused) I=$([ "$I_OK" = 1 ] && echo accepted || echo refused) K-hold=$([ "$K_HOLD_OK" = 1 ] && echo accepted || echo refused) K-detection=$K_VERDICT"
