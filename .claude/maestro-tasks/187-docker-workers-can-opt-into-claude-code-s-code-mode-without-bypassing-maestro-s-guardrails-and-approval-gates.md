# Docker workers can opt into Claude Code's Code Mode without bypassing Maestro's guardrails and approval gates

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Claude Code's experimental Code Mode (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`, Claude Code v2.1.323+, interactive terminal sessions only) lets the model batch tool calls in one JavaScript snippet run through a `REPL` tool. Add an opt-in project setting (e.g. `worker_code_mode` in `.claude/maestro.json`, default off, recorded per worker at launch like `worker_runtime`) that starts containerized workers with Code Mode on.

First check, before wiring anything, and report the findings: (1) whether the tool calls inside a `REPL` snippet still reach the project's PreToolUse hooks matched on Bash/Edit/Write (the guardrails hook, the human-review/commit/merge approval gate, the manager-approval gate); if they do not, the gates must also match `REPL` so a worker can never commit or merge without its approval record; (2) whether Code Mode works with the inference-only `claude setup-token` token; (3) how to skip the one-time 'Yes, turn on Code Mode' confirmation in an unattended container (the image pre-fills `~/.claude.json` for onboarding and trust today) — assumed possible, unverified; (4) that Code Mode needs a full model id, so a `worker_model` alias such as `sonnet` must be resolved or rejected with a clear message when Code Mode is on. The variable is ignored in project settings, so the launcher passes it as a container env var. If any of (1)-(3) cannot be made safe, stop and report instead of shipping the switch.

Includes core logic in the worker runtime, the maestro.json schema and the app's /maestro page switch (alongside the Docker and manager-approval switches), the manager skill's note on when the setting takes effect, tests, generated libs, and a plugin patch bump. Finish with one live trial on a low-risk task, run by the user.

## Acceptance criteria

- [ ] The report states, from a real session, whether REPL-batched tool calls reach Bash/Edit/Write PreToolUse hooks, and the approval and guardrail gates fire for them either way
- [ ] A worker launched with the setting on starts in Code Mode with no confirmation prompt; with it off, the launch command is unchanged
- [ ] With Code Mode on and a model alias set, the launcher resolves it to a full id or refuses with a message naming the fix
- [ ] The setting is recorded per worker at launch; changing it later affects only later workers
- [ ] The app's /maestro page exposes the switch; maestro.json validation accepts it
- [ ] Tests cover the launch args with and without the setting and the alias handling; the full suite is green
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, the generated libs are rebuilt and the .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts, epics.ts (per-worker record), plugin-entries/maestro-worker-runtime.ts
- approval / guardrail hook matchers (human-review-gate.ts, settings hooks) if REPL needs matching
- maestro.json schema, apps/maestro/src/renderer maestro page, IPC contract
- plugins/maestro/skills/maestro-manager/SKILL.md
- generated libs and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version, patch); after 185

## Blocked by

- `185-a-session-renamed-with-rename-after-it-started-is-recorded-under-its-new-name-and-set-manager-stops-overriding-an-explicit-name-with-a-stale-generated-one.md`
