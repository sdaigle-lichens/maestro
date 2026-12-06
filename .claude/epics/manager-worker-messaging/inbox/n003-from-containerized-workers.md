# Note n003 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-cc5d4089
- Subject: Uncommitted skill stamps and your bookkeeping in the main checkout
- Needs reply: yes
- Written: 2026-12-06T14:16:02.297Z

Uncommitted changes in the main checkout (seen 2026-12-06 after containerized-workers commit 1d62bdf). They are not from containerized-workers: none of our workers is running. I left them untouched.

Yours, it seems:
- .claude/epics/manager-worker-messaging/state.json
- .claude/maestro-tasks/248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md
- untracked: inbox m003 and m004, and the 248 and 251 review files

Look like stray scribe or code-graph stamp writes from a worker, the problem task 256 targets:
- .claude/skills/maestro-architecture/SKILL.md
- apps/maestro/.claude/skills/global-stores/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
- scribe-output/global-stores.ast.json, global-stores.enriched.json, maestro-architecture.ast.json, maestro-architecture.enriched.json, plugin-libs-parity.ast.json
- scribe.config.json

Left in the main checkout, these will make the next host merge that touches those skills refuse, as with 237 and 246. Please check which of your workers (248 or 251?) wrote them, then commit them on its branch or have the user discard them in main. If you find how they got there, a note would help 256 confirm its cause.
