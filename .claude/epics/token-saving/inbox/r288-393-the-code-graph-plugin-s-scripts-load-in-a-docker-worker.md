# Report r288: 393-the-code-graph-plugin-s-scripts-load-in-a-docker-worker.md

- Task: 393-the-code-graph-plugin-s-scripts-load-in-a-docker-worker.md
- Written: 2026-12-22T13:14:58.740Z
- From session: token-saving-393

Outcome: done. Task 393's root cause is found and fixed in Maestro's image build; the code-graph plugin needed no change.

Commit: 32b3681a607306822b0181cb064bd191b4fb6f44 on task-393 (base 00b1711d).

Root cause (criterion 1): the failing image came from the sandbox-exempt build (339). Evidence: marketplaces/maestro and marketplaces/turborepo held only .claude-plugin/ and plugins/, with the cacheMarketplaceJson manifest. The missing path came from known_marketplaces.json. The image recorded code-graph as a 'directory' marketplace, but the project's .claude/settings.json extraKnownMarketplaces declares it 'github' (sdaigle-lichens/code-graph). At container start, Claude Code re-cloned it from GitHub: a fresh shallow clone with .git/shallow and a "./plugin" manifest, and known_marketplaces.json rewritten to github with lastUpdated at start. The clone replaced marketplaces/code-graph/plugins/code-graph after the session had loaded skills from there. CLAUDE_PLUGIN_ROOT and the skill text were not the cause.

Fix: worker-runtime.ts adds declaredMarketplaceSources() and MarketplacePin.declaredSource. knownMarketplacesJsonFor writes the declared source with the container installLocation. The credentials-in-URL check and imageTagInputs cover the declared source too. withCacheMarketplaces is unchanged, so 339's rule holds.

Tests: worker-declared-marketplace-393.test.ts has 16 tests. They cover criterion 2 as reframed by m045 (the declared source is in known_marketplaces.json), criterion 3 (./plugins/<name> with no declaration still works) and criterion 4 (the exempt build reads nothing from the source folder). "Fails before the fix" was reasoned from the diff, not executed; the reviewer accepted that.

Run on this commit's tree: pnpm --filter maestro typecheck exit 0. Affected tests: parity, 393, worker-runtime, 339, 279, 286 = 6 files, 303/303 passed (after the host's refresh:runtime). full verification left to the landing.

Reviews: manager m045 on-track; cold review PASS; reviewer PASS. Docs: workers-and-landing skill updated (container sub-concept), graph extracted and applied.

Known gap (per m045): a marketplace declared as 'directory' in extraKnownMarketplaces is not covered.
Other findings: no test was run in a real container. Claude Code may still re-clone the marketplace folder at start, because the image copy has no .git; the plugin now loads from its cache copy. A declared 'file' source (a host path) passes through unfiltered, which is not a regression.

Landing: the plugins/maestro/.claude-plugin/plugin.json patch bump is still to do; per the ticket, whoever merges applies it in the merge turn.

Post-mortem: clean session, nothing recorded.

Suggested ticket changes: none for 393. Possible follow-up: cover a 'directory' declaration in extraKnownMarketplaces.
