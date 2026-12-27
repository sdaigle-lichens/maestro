# Merge request: 408

**Task-branch tip:** bbc458505be472816382d3f8b3914df35f1f695e on task-408. It is the merge of a0a352e4 (main) into fe190829.

**Full suite:** `pnpm verify` (verify_command) passed on bbc45850, which contains a0a352e4, and was recorded GREEN by `tested --base a0a352e4`. Log: .claude/logs/verify-20261226T223725.log.

**Merge commit contents:**
- The only conflict, scribe-output/guard-design.ast.json, was regenerated on the host by code-graph 0.3.78, not hand-merged.
- just plugin-libs rebuilt the libs. The auto-merged maestro-epic.cjs bundle differed from the rebuild by one line, which is now fixed. The host's refresh:runtime refreshed the mirrors. The parity test, git-wrappers-408 and epic-fold-403 pass: 301/301.
- Version rule: plugin.json is 0.16.162 (main had 0.16.161 from 403), and .claude/maestro.json and agent-forks.json are stamped to match.

**Branch commits:** cdb2423e (fix), fe190829 (the test derives its wrapper list from WRAPPER_NAMES), bbc45850 (the merge). The done reports are r032 and r034.
