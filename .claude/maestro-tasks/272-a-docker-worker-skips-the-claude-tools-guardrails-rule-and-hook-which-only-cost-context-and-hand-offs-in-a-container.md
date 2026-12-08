# A Docker worker skips the claude-tools guardrails rule and hook, which only cost context and hand-offs in a container

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

claude-tools' setup-claude-guardrails installs an always-loaded rule (.claude/rules/guardrails.md, about 3.9 KB, about 1,000 tokens per session) and a PreToolUse hook (.claude/hooks/guardrails.mjs). Both are written for a sandboxed host session: they say to hand the user `!` commands, never cd, run one command per call, and so on. In a Docker worker the container is the isolation and Claude Code's sandbox is off (tasks 184 and 233). There the rule only costs context and pushes the worker into needless user hand-offs, and the hook only blocks calls. ai-dev-tools built the opt-out (session ai-dev-tools-f7, 2026-12-08): with CLAUDE_GUARDRAILS=off in its environment, guardrails.mjs exits 0 straight away. This is claude-tools 0.11.4, commit cdb848d on ai-dev-tools branch feat/guardrails-container-opt-out, not merged when this task was written; check it has shipped before relying on it. (1) The rule: add `"claudeMdExcludes": ["**/.claude/rules/guardrails.md"]` to the managed settings baked into the worker image (/etc/claude-code/managed-settings.json, task 233's generator), next to the sandbox switch and the secret-file deny rules. Claude Code documents claudeMdExcludes at every settings layer, rules files included (https://code.claude.com/docs/en/memory#exclude-specific-claude-md-files); this is assumed, unverified in a container. The managed settings are the place for it because the docs do not say whether a `claude --settings` override honors the key. (2) The hook: add `-e CLAUDE_GUARDRAILS=off` to the worker's docker run arguments. In this repo the hook is registered in settings.local.json, whose hooks the container copy already drops (task 186), so this matters for projects that register it in the shared settings.json. The secret-file deny rules and the docker-only secret guard must stay exactly as they are, and so must the project's own deny rules. Host sessions are unchanged. Prove it live in a real worker: /memory there does not list the guardrails rule, while it does on the host. Also prove that a project whose settings.json registers the guardrails hook does not have it refuse a call in the worker. A check that needs Docker is handed to the user on the host. Includes code in the worker image builder and launcher, tests, the image tag changing with the managed settings (as task 233 already does), docs in maestro-architecture (hooks sub-concept) about what a worker loads, a patch bump of the maestro plugin, regenerated libs, refresh:runtime mirrors and the parity test.

Manager direction (2026-12-08): claude-tools 0.11.4 has shipped (ai-dev-tools main 3741745 merges cdb848d; guardrails.mjs exits 0 when `CLAUDE_GUARDRAILS === "off"`), so the hook part can rely on it. A project's hook is a COPY under .claude/hooks/ made by setup-claude-guardrails, so the switch only works once that copy is refreshed: this repo's own .claude/hooks/guardrails.mjs did not have it yet on 2026-12-08. The live hook check must use a project whose copy has the switch, and the docs say a project needs claude-tools 0.11.4's hook copy for it.

## Acceptance criteria

- [ ] The worker image's managed settings carry claudeMdExcludes for **/.claude/rules/guardrails.md, and the image tag changes with it (tests)
- [ ] The worker's docker run arguments include CLAUDE_GUARDRAILS=off; the prepare and install steps need no change unless they run Claude (tests)
- [ ] Live in a real worker: /memory does not list .claude/rules/guardrails.md, and a guardrails hook registered in a project's settings.json does not refuse a call (checked on the host by the user if the sandbox cannot run Docker)
- [ ] The secret-file deny rules, the docker-only secret guard and the project's own deny rules still apply in the worker; host sessions load the rule and run the hook as before
- [ ] claude-tools 0.11.4 (the CLAUDE_GUARDRAILS=off switch) is confirmed shipped before the hook part relies on it, or the done report says it has not
- [ ] maestro-architecture documents what a Docker worker skips and why; plugin version patch bump, libs regenerated, refresh:runtime mirrors current, parity test passes, full suite green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (managed settings generator, workerRunArgs)
- apps/maestro/test/core/worker-runtime*.test.ts
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and .claude/scripts mirror (generated)
- .claude/skills/maestro-architecture (hooks sub-concept)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 256, 271 and 273 (also worker-runtime.ts, libs, plugin.json): whichever merges later rebases

## Blocked by

None — can start immediately
