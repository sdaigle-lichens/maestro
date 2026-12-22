# The code-graph plugin's scripts load in a Docker worker

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a Docker worker, the code-graph plugin's load-concept-skills failed: Cannot find module /home/worker/.claude/plugins/marketplaces/code-graph/plugins/code-graph/scripts/code-graph.cjs, while the files were found under marketplaces/code-graph/plugin/scripts (p096). In the sandbox-exempt image build (339) the image's marketplace manifest and its copy agree on ./plugins/<name>; only the build that copies the marketplace's own source folder keeps code-graph's ./plugin layout. So the failing path probably comes from mixing the two builds or from another file. First find which build made the failing image and where the missing path came from (CLAUDE_PLUGIN_ROOT, installed_plugins.json, known_marketplaces.json, the manifest, or the skill text). Then fix only that, so a local-directory marketplace whose plugin source is not ./plugins/<name> loads in the container. If the cause lies in the code-graph plugin, the report says so with the evidence and no Maestro code changes. Plugin code, tests; generated libs rebuilt, mirrors refreshed, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] The report names the build that made the failing image and the file the missing path came from, with evidence
- [ ] A test that fails before the fix and passes after shows the plugin's script path resolves for a local marketplace whose plugin source is ./plugin
- [ ] A marketplace whose plugin source is ./plugins/<name> still works (test)
- [ ] The sandbox-exempt build still reads nothing from the marketplace's own source folder (339's rule holds)

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (image build: marketplace manifest, known_marketplaces, installed_plugins, copy step)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order B then G, G rebases

## Blocked by

None — can start immediately
