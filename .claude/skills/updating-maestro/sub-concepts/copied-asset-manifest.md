# The copied set (path 1)

Path 1 delivers by **file copy**: `STATIC_ASSETS` + `HOOK_SCRIPTS`, mirrored by hand in `install.ts` and
`maestro-install.js`, is what a project physically gets. `installing-maestro`'s manifest sub-concept lists
every file; this is how each kind fails when it is missing or stale.

| Files | What to know |
| --- | --- |
| `maestro-step1-gates.cjs` (`032`), `maestro-step4-gate.cjs` (`046`), `maestro-end-skills.cjs` (`089`) | `STATIC_ASSETS`, injected by the orchestrator as `!`-prefixed `node .claude/scripts/…`. **Absence is fatal**: `/maestro` aborts. `maestro-check-runtime.cjs`'s `SKILL_INVOKED_SCRIPTS` looks for them. Each needs a template frontmatter grant an update does not deliver: [the frontmatter trap](frontmatter-trap.md). |
| `lib/maestro-skill-lists.cjs` (`089`) | `resolveSkillLists`, required by the Step 1 and end-skills scripts. `/to-maestro-tasks` calls `maestro-step1-gates.cjs --for to_maestro_tasks` from the plugin's own copy, not the project's. |
| `lib/maestro-report-defaults.cjs`, `lib/maestro-handoff-defaults.cjs` (`035`) | Required by `maestro-inject-agent-context`. **Absence is invisible**: both requires sit in a try/catch, so the two global sqlite tiers vanish for the project's copy while the plugin's copy, with the whole `lib/` beside it, goes on answering. The arbitration winner then decides what an agent is told. |
| `lib/maestro-agent-sync.cjs` | Required by `maestro-agent-forks.cjs` and, since `0.4.0`, by the `maestro-step0` hook directly (`computeAgentSync`). |
| `maestro-workflow-drift.cjs` + `lib/maestro-seed.cjs` (`162`) | `/maestro-update` step 8 runs the script, a read-only report comparing against the seed builder (`defaultV3Config`). |
| `maestro-step0`, `maestro-enable-task-routing` (`047`) and the other hooks | **`HOOK_SCRIPTS`**, not `STATIC_ASSETS`: they get the `.js` → `.cjs` rename, and in the project form need their `settings.json` registrations merged as well as the file copied. |

**Handoff templates are not copied (`033`).** An install *syncs* `.claude/handoffs/<sender>/<receiver>.md`
for exactly the routes the workflows wire, tracked by `syncedFrom` so a hand-edit survives. The shipped
floor rides inside `lib/maestro-session.cjs`: edit `handoff-seeds.ts` without re-running
`build:plugin-libs` and every hook keeps serving the old protocol, silently.

## Keeping the two manifests in step

A file added to one implementation and not the other is a bug. Two tests catch it:

- `test/core/parity.test.ts` asserts the two `STATIC_ASSETS` `src` sets are **equal** (`032`);
- `test/core/install.test.ts` scans every copied script for relative `require()` specifiers and asserts
  the manifest copies each target, so a lib forgotten in *both* lists fails too (`035`).

When the manifest changes, `installedRuntimeId` and `shippedRuntimeId` differ for every installed project:
**each reports stale exactly once and re-copies.** That is this path working, not a regression.

## Step 0 reaches a project only as a script plus its registrations

Since `0.4.0` Step 0 is the `maestro-step0` hook, not prose in the `Maestro:STEPS` region, so no template
sync can carry it. In the project form it takes a re-pull, then an update. A project that never updates
gets no readiness check and **no warning that none happened**.
