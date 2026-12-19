# 368: large files worth splitting

Scope: `apps/`, `packages/` and the hand-written code under `plugins/`, measured on the task-368 branch after
the worker-runtime split. Generated files (`plugins/maestro/scripts/lib/*.cjs`), tests and `.d.ts` files are left out.

## How the saving is estimated

- **Tokens per line.** One token per 4 characters of source, measured per file from its byte count. That
  comes to 10-13 tokens per line here (worker-runtime.ts: 152,612 bytes over 3,155 lines, about 12 tokens a
  line). A flat 10 tokens a line underestimates these files by about 20%.
- **The saving.** An agent that needs one concern of a file reads the whole file today. After a split it
  reads the module that holds that concern. The saving per read is the whole file minus the largest
  module the split would leave. That is a lower bound: most tasks touch a smaller module than the largest.
- Grep and partial reads already avoid some of this. The figures are for the common case seen in Maestro
  runs: a builder or reviewer reads the whole file named in the task.

## The 20 largest files

| File | Lines | Top-level exports | Tokens (bytes / 4) |
| --- | --- | --- | --- |
| `plugins/maestro/scripts/maestro-task-status.cjs` | 4808 | 0 | ~61k |
| `apps/maestro/src/core/epics.ts` | 3574 | 172 | ~40k |
| `apps/maestro/src/core/worker-runtime.ts` | 3155 | 180 | ~38k |
| `apps/maestro/src/core/contracts.ts` | 2818 | 155 | ~33k |
| `apps/maestro/src/core/agent-sdk.ts` | 2186 | 32 | ~27k |
| `apps/maestro/src/renderer/src/routes/maestro.tsx` | 2178 | 1 | ~23k |
| `apps/maestro/src/core/approval-guard.ts` | 2121 | 14 | ~27k |
| `apps/maestro/src/core/protected-plugin.ts` | 2074 | 65 | ~23k |
| `apps/maestro/src/renderer/src/components/workflow-canvas.tsx` | 1933 | 1 | ~20k |
| `apps/maestro/src/shared/ipc.ts` | 1923 | 34 | ~24k |
| `plugins/maestro/scripts/maestro-install.js` | 1716 | 0 | ~22k |
| `apps/maestro/src/main/ipc.ts` | 1667 | 2 | ~20k |
| `plugins/maestro/scripts/maestro-epic.cjs` | 1597 | 0 | ~23k |
| `plugins/maestro/scripts/maestro-worker-runtime.cjs` | 1558 | 0 | ~19k |
| `apps/maestro/src/core/install.ts` | 1341 | 38 | ~18k |
| `apps/maestro/src/renderer/src/components/session-pane.tsx` | 1153 | 1 | ~13k |
| `apps/maestro/src/core/worktree-footprint.ts` | 1068 | 28 | ~12k |
| `apps/maestro/src/main/claude-session.ts` | 1057 | 18 | ~12k |
| `apps/maestro/src/core/repl-code.ts` | 1042 | 8 | ~11k |
| `apps/maestro/src/core/manager-approval.ts` | 990 | 62 | ~11k |

`worker-runtime.ts` was 3,730 lines (about 45k tokens) before this task; the compose-services config,
the image record and prune's planning now live in `worker-services-config.ts`, `worker-image-record.ts`
and `worker-prune-plan.ts`.

## Ranked: worth splitting

| Rank | File | Unrelated concerns in it | Proposed split | Est. saving per read |
| --- | --- | --- | --- | --- |
| 1 | `plugins/maestro/scripts/maestro-task-status.cjs` (4,807 lines, ~61k tokens) | claims and sessions; worktree prepare and grants; merge, hold-aside and tracker conflicts; landing preconditions and delivery | One `require`d module per concern next to the CLI (claims, prepare, merge, tracker). Hand-written: a copied script becomes `.cjs`, so requires must name the `.cjs` path, and each new file joins the install manifest. | ~45k (the merge half is ~25k) |
| 2 | `apps/maestro/src/core/epics.ts` (3,573 lines, ~40k, 172 exports) | epic state and locking; the inbox entry types and writers; workers and launch settings; approval routing; the merge turn, test record and suite failures | `epic-state.ts`, `epic-inbox.ts`, `epic-workers.ts`, `epic-merge-turn.ts`; `epics.ts` keeps the CLI-facing glue | ~28k |
| 3 | `apps/maestro/src/core/worker-runtime.ts` (3,154 lines, ~38k, 180 exports) | settings filters and the kept transcript; mounts; worker secrets (`285`); image inputs and the Dockerfile (`286`); the token; `docker run` arguments | Continue this task: `worker-secrets.ts` (`checkWorkerSecrets`, env file, credentials), `worker-dockerfile.ts` (`parseWorkerImage`, `checkDockerfileFragment`, `dockerfileFor`) | ~25k |
| 4 | `apps/maestro/src/core/approval-guard.ts` (2,120 lines, ~27k) | shell expansion (globstar, braces, expanders); trust of shipped scripts; judging shells and programs; landing stops | `shell-expand.ts`, `script-trust.ts`, `landing-stops.ts`. Guarded file: each new module joins `guarded-files.txt`, and the split itself takes a cold review. | ~18k |
| 5 | `apps/maestro/src/core/protected-plugin.ts` (2,073 lines, ~23k) | the pinned-command table and protected copy; git hardening for excluded runs (config overrides, verified checkouts, scratch objects, shell parsing of git) | `excluded-git.ts` for the hardening half. Guarded, as above. | ~12k |
| 6 | `apps/maestro/src/core/contracts.ts` (2,817 lines, ~33k, 155 exports) | type-only, but for unrelated domains: avatars, agents and forks, install and sync reports, settings, the Claude preview | One types file per domain; `contracts.ts` re-exports. Type moves are cheap and risk-free. | ~25k, but agents mostly grep it rather than read it, so the real saving is lower |
| 7 | `apps/maestro/src/core/agent-sdk.ts` (2,185 lines, ~27k, 32 exports) | billing env and the smoke run; one-shot sessions; the pane session; effective settings resolution | `agent-smoke.ts`, `pane-session.ts`, `effective-settings.ts` | ~15k |
| 8 | `apps/maestro/src/renderer/src/routes/maestro.tsx` (2,177 lines, ~23k) and `components/workflow-canvas.tsx` (1,932 lines, ~20k) | one route or component holding many sections, each with its own state | one component file per section | ~12k each |
| 9 | `plugins/maestro/scripts/maestro-install.js` (1,715 lines, ~22k) | gitignore and exclude editing; hook registration; sandbox and permission entries; asset copy and seed sync | split the gitignore/exclude half out. Same `.cjs` caveat as rank 1. | ~10k |

## Not worth splitting

- `apps/maestro/src/shared/ipc.ts` (1,922 lines) and `apps/maestro/src/main/ipc.ts` (1,666 lines): each is one
  concern by design (the typed channel contract, and the list of thin adapters). Agents read slices.
- `plugins/maestro/scripts/maestro-epic.cjs` and `maestro-worker-runtime.cjs` (about 1,600 lines each): one
  subcommand dispatcher each over the generated libs; the logic is already in `src/core`.
- Files under 1,100 lines: the saving per read is below ~5k tokens.

## Proposed rule (for the user to add)

Proposed path: `.claude/rules/file-size.md`.

```markdown
# File size

A source file over 1,500 lines, or holding two concerns a task would touch separately, is split by
concern before it grows further. A task that would take a file past 1,500 lines moves a whole concern
out to a named module in the same change, or says in its report why it did not.

- Split by concern, not by size: each new module holds one group a task reads on its own.
- Move code without changing behaviour; tests change only their import paths.
- No import cycles: the new module imports from the old file, never the other way round.
- A split of a file listed in `.claude/skills/guard-design/guarded-files.txt` adds each new module there.
- A split of a `plugin-entries` import graph rebuilds the plugin libs and keeps every export.
- Generated files (`plugins/*/scripts/lib/`) and test files are exempt.
```
