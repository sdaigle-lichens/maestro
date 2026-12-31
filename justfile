# Run `just` with no arguments to list recipes.
default:
    @just --list

# Install workspace dependencies
install:
    pnpm install

# Run the Maestro desktop app in dev mode
dev:
    pnpm --filter maestro dev

# Build and preview the Maestro desktop app
start: build
    pnpm --filter maestro start

# Serve a checkout's renderer to a browser with sample data, no Electron: `just preview [checkout] [port]`.
# Runs until stopped; the pages it can show and their URLs are in the script's header.
[no-cd]
[no-exit-message]
[positional-arguments]
preview *args:
    @node {{ quote(justfile_directory() / "scripts" / "preview.mjs") }} "$@"

# Build every package and app
build: (_quiet "build" "pnpm build")

# Regenerate plugins/maestro/scripts/lib/*.cjs from plugin-entries/*.ts
plugin-libs:
    pnpm --filter maestro build:plugin-libs

# ESLint, then the secret scan (tree and range) and the plugin version check, outside Turbo's cache
lint: (_quiet "lint" "pnpm lint")

# Install or refresh the secret scan's pre-commit hook in this repository's git hooks folder, with the
# plugin's shared installer. The scan is copied from the installed (protected) Maestro plugin copy, never from
# this worktree; a pre-commit hook of your own and the reference-transaction hook are left as they are.
install-git-hooks:
    @node plugins/maestro/scripts/maestro-secret-scan-hook.cjs install .

# Prettier check across the repo
check: (_quiet "check" "pnpm check")

typecheck: (_quiet "typecheck" "pnpm typecheck")

# One full run at a time on this machine; a second one from this checkout is refused.
# Run every package's tests
test: (_quiet "test" "MAESTRO_VERIFY_REFUSE_DUPLICATE=1 pnpm test")

# One full run at a time on this machine; a second one from this checkout is refused.
# lint + check + typecheck + test
verify: (_quiet "verify" "MAESTRO_VERIFY_REFUSE_DUPLICATE=1 pnpm verify")

# What filled a Claude session's context, from one or more transcripts: sizes and names only, read-only.
# Host sessions: ~/.claude/projects/<key>/<session-id>.jsonl; Docker workers: ~/.cache/maestro/workers/<project>/<worker>/.
# A relative path resolves from where `just` is run ([no-cd]). The method and limits are in the script's header.
[no-cd]
[no-exit-message]
[positional-arguments]
context-report +transcripts:
    @node {{ quote(justfile_directory() / "scripts" / "context-report.mjs") }} "$@"

# Typical and highest duration, peak RAM and cores of the recorded full test runs, by environment and
# command. Only successful runs that were queued alone and really ran maestro's tests count.
verify-stats:
    @node scripts/verify-runs.mjs summary

# The tests the current change affects (imports, changed message or command text, a fixed guard list), run once:
# counts, failures and a log path; exit 2 INCOMPLETE when it can't work out the selection. Not the full run,
# which stays at the landing. --base <rev>, --range <a>..<b> (a replay), --list (select only, run nothing).
[no-exit-message]
[positional-arguments]
affected-tests *args:
    @node scripts/affected-tests.mjs "$@"

# Write prettier formatting
format: (_quiet "format" "pnpm format")

# Format one file in place (used by the Claude auto-lint-format hook)
[no-exit-message]
format-file file:
    @pnpm exec prettier --write --ignore-path .prettierignore {{ quote(file) }}

# Lint one file, no fixes (used by the Claude auto-lint-format hook). A file under apps/<pkg>/ or
# packages/<pkg>/ is linted from that package's dir, so with its own eslint and config; any other
# file with the root config. A relative path resolves from where `just` is run ([no-cd]). A file
# the applicable config ignores fails with "NOT linted" instead of ESLint's exit-0 warning.
# Not a shebang recipe: see `_quiet`.
[no-cd]
[no-exit-message]
lint-file file:
    @f={{ quote(file) }}; \
    case "$f" in /*) ;; *) f="$PWD/$f" ;; esac; \
    d="$(dirname "$f")"; \
    [ -f "$f" ] && d="$(cd "$d" && pwd -P)" || { echo "lint-file: NOT linted: no such file: $f" >&2; exit 2; }; \
    f="$d/$(basename "$f")"; \
    root="$(cd {{ quote(justfile_directory()) }} && pwd -P)"; \
    case "$f" in "$root"/*) rel="${f#"$root"/}" ;; *) echo "lint-file: NOT linted: $f is outside $root" >&2; exit 2 ;; esac; \
    case "$rel" in apps/*/*|packages/*/*) pkg="$(printf '%s\n' "$rel" | cut -d/ -f1-2)" ;; *) pkg="" ;; esac; \
    out="$(cd "$root${pkg:+/$pkg}" && pnpm exec eslint "$f" 2>&1)"; \
    status=$?; \
    [ -n "$out" ] && printf '%s\n' "$out"; \
    [ "$status" -ne 0 ] && exit "$status"; \
    if printf '%s\n' "$out" | grep -q "File ignored"; then \
        by="the repository root"; \
        if [ -n "$pkg" ]; then by="$pkg"; ls "$root/$pkg"/eslint.config.* >/dev/null 2>&1 || by="the repository root ($pkg has none of its own)"; fi; \
        echo "lint-file: NOT linted: $rel is ignored by the ESLint config of $by" >&2; \
        exit 1; \
    fi

# Local design studio (Docker). The compose file lives in the ai-dev-tools checkout; override with DESIGN_STUDIO_DIR.
design_studio_dir := env('DESIGN_STUDIO_DIR', home_directory() / 'gits/ai-dev-tools/apps/design-studio')
design_studio_port := env('STUDIO_PORT', '3009')

# Build and start the design studio for this repo
design-studio:
    PROJECT_DIR="{{ justfile_directory() }}" STUDIO_PORT={{ design_studio_port }} HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose -f "{{ design_studio_dir }}/docker-compose.yml" -p design-maestro up -d --build
    @echo "Design studio: http://localhost:{{ design_studio_port }}"

# Stop the design studio
design-studio-down:
    PROJECT_DIR="{{ justfile_directory() }}" docker compose -f "{{ design_studio_dir }}/docker-compose.yml" -p design-maestro down

# Run a command quietly: only a summary on success (with the SANDBOX SKIPS line, if the run printed one),
# the tail of the output and the log path on failure.
# The fifo carries with-verify-slot.mjs's status lines ("waiting for ...") past the log to the caller.
# Its reader ends by itself when this shell does, so a killed recipe leaves no process behind.
# Not a shebang recipe: just writes those under XDG_RUNTIME_DIR, which Claude's sandbox can't write.
[private]
[no-exit-message]
_quiet label cmd:
    @if [ -n "${FULL_OUTPUT:-}" ]; then {{cmd}}; exit $?; fi; \
    log="$(mktemp "${TMPDIR:-/tmp}/just-{{label}}.XXXXXX")" || exit 1; \
    MAESTRO_VERIFY_NOTICE="$log.notice"; export MAESTRO_VERIFY_NOTICE; \
    mkfifo "$MAESTRO_VERIFY_NOTICE" || exit 1; \
    cat "$MAESTRO_VERIFY_NOTICE" >&2 & \
    exec 3>"$MAESTRO_VERIFY_NOTICE"; \
    { {{cmd}}; } >"$log" 2>&1 3>&-; \
    status=$?; \
    exec 3>&-; wait; rm -f "$MAESTRO_VERIFY_NOTICE"; \
    if [ "$status" -eq 0 ]; then \
        echo "ok: {{label}} passed ($(wc -l <"$log" | tr -d ' ') lines of output hidden). Last lines:"; \
        tail -n 3 "$log"; \
        grep -aoE 'SANDBOX SKIPS [0-9]+.*' "$log" || true; \
        rm -f "$log"; \
    else \
        echo "FAILED: {{label}} (exit $status). Last 80 lines of output:"; \
        tail -n 80 "$log"; \
        echo "Full log: $log"; \
        exit "$status"; \
    fi
