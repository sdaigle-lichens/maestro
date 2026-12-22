# 393 — commit request

**Proposed commit** on task-393 (base 00b1711d63de9429d90b80f662a04dbd932edaf5):

    fix(worker): carry the project-declared marketplace source into the image (393)

    The sandbox-exempt image build (339) wrote code-graph into known_marketplaces.json
    as a 'directory' marketplace, while the project's .claude/settings.json
    extraKnownMarketplaces declares it 'github'. At container start, Claude Code
    re-cloned the marketplace (./plugin layout) over the baked ./plugins/code-graph
    folder, so loaded skill paths broke (p096). known_marketplaces.json now carries
    the declared source with the container installLocation; 339's rule is unchanged.

**Files staged by path:**
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/test/core/worker-declared-marketplace-393.test.ts (new)
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (generated)
- .claude/scripts/lib/maestro-worker-runtime.cjs (mirror, from the host's refresh:runtime)
- .claude/skills/workers-and-landing/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/container.md (docs; a skill change)
- scribe-output/workers-and-landing.ast.json (generated graph)

**Verified on this tree:** `pnpm --filter maestro typecheck` exit 0. Affected tests: parity, worker-declared-marketplace-393, worker-runtime, worker-build-context-339, worker-skip-plugins-279, worker-image-dockerfile-286 = 6 files, 303/303 passed. Full verification left to the landing (the `tested` run in the merge turn).

**Reviews:** manager review m045 on-track; cold review PASS; reviewer PASS.

**Known gap:** a marketplace declared as 'directory' in extraKnownMarketplaces is not covered. No test was run in a real container.

**Version rule:** every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json (patch). Per the ticket, whoever merges applies it in the merge turn.
