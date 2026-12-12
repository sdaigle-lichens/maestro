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

# Build every package and app
build: (_quiet "build" "pnpm build")

# Regenerate plugins/maestro/scripts/lib/*.cjs from plugin-entries/*.ts
plugin-libs:
    pnpm --filter maestro build:plugin-libs

lint: (_quiet "lint" "pnpm lint")

# Prettier check across the repo
check: (_quiet "check" "pnpm check")

typecheck: (_quiet "typecheck" "pnpm typecheck")

# One full run at a time on this machine; a second one from this checkout is refused.
# Run every package's tests
test: (_quiet "test" "MAESTRO_VERIFY_REFUSE_DUPLICATE=1 pnpm test")

# One full run at a time on this machine; a second one from this checkout is refused.
# lint + check + typecheck + test
verify: (_quiet "verify" "MAESTRO_VERIFY_REFUSE_DUPLICATE=1 pnpm verify")

# Write prettier formatting
format: (_quiet "format" "pnpm format")

# Format one file in place (used by the Claude auto-lint-format hook)
[no-exit-message]
format-file file:
    @pnpm exec prettier --write --ignore-path .prettierignore {{ quote(file) }}

# Lint one file, no fixes, with the eslint of the package it is run from (used by the Claude auto-lint-format hook)
[no-cd]
[no-exit-message]
lint-file file:
    @pnpm exec eslint {{ quote(file) }}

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

# Run a command quietly: only a summary on success, the tail of the output and the log path on failure.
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
        rm -f "$log"; \
    else \
        echo "FAILED: {{label}} (exit $status). Last 80 lines of output:"; \
        tail -n 80 "$log"; \
        echo "Full log: $log"; \
        exit "$status"; \
    fi
