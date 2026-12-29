# Commit request: task 427

Commit on branch task-427, on top of f52371a (HEAD, uncommitted tree).

Message:
    fix(approval-guard): a script that only writes a file is not refused as a commit (427)
    
    The landing gate now reports no landing stop for a REPL script that
    confinedReplRefusal admits (tools.Write/Edit, plain code, literal read-only
    shell). Inner tool calls still reach the hooks by themselves. A refused
    script's message names tools.Write, tools.Edit and the test-file route.
    Tests pin the write-only shapes per mode and the allow-list dependency.
    Docs: guard-design landing-snippets notes, hooks.md. Plugin 0.16.178.
    
    Task: 427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md
    

Files, staged by path, all of them task-427's own:
- Code: apps/maestro/src/core/approval-guard.ts, repl-code.ts (comment), plugin-entries/maestro-epic.ts
- Plugin: plugins/maestro/scripts/maestro-approval-guard.js, plugins/maestro/scripts/lib/maestro-epic.cjs (generated), plugins/maestro/.claude-plugin/plugin.json (0.16.178)
- Host refresh output: .claude/scripts/maestro-approval-guard.cjs, .claude/scripts/lib/maestro-epic.cjs, plus the version stamps in .claude/maestro.json and .claude/agent-forks.json
- Tests (new): apps/maestro/test/core/landing-write-only-427.test.ts, landing-write-only-hook-427.test.ts, apps/maestro/test/helpers/landing-worker-427.ts
- Docs: .claude/skills/guard-design/SKILL.md, guard-design/sub-concepts/landing-snippets.md (new), .claude/skills/maestro-architecture/sub-concepts/hooks.md, scribe-output/guard-design.ast.json
- Notes: .claude/maestro-tasks/notes/427-…{review,question,question-refresh}.md

Checks run in the container on this tree, after the host refresh:
- `pnpm exec vitest run`, 42 files: parity, both 427 files, landing-212 and qa, and every approval-guard*, channel-only-repl-223*, repl-guard* and landing-gate* file. 1823 passed, 4 skipped, 0 failed. Parity 066 and 087 are green now that the refresh ran.
- `just typecheck`: ok.
- `just lint` (ESLint, auto-lint scope, secret scan, plugin version check): ok.
- Sandbox-skipped tests: this change touches none of their paths, so no extra line is needed.

full verification left to the landing (the `tested` run in the merge turn).

Open points:
- Criterion 7 (the pin that the strict check never admits a script that starts a process or runs a literal commit) was checked by reading only: 14 refused shapes. No mutation run, because a guard refused the scratch edit.
- landing-212 (330) failed on the host's scratch copy and passes in the container; the cause is unproven.
- This touches .claude/skills/** and .claude/scripts/** (files the host runs) and a guard: the merge needs your recorded answer for that commit.
- In the merge turn, after 428: plugin.json to 0.16.179, libs rebuilt, a second host refresh.
