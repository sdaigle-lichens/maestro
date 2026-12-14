# Agent-fork body hashing uses the shared sha256 helper

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Follow-up to 307, which exported one sha256 helper (full hex digest) from apps/maestro/src/core/shared-stamp.ts and moved install, handoff-sync and report-sync onto it. The agent-fork record's body hash (hashAgentBody in apps/maestro/src/core/agent-fork-record.ts) still computes a full-hex sha256 inline; make it call the shared helper instead, and drop the node:crypto import if nothing else in that file uses it. Behaviour-preserving: the digest must be byte-identical, because stored fork records compare against it. Code change plus a test that pins the digest of a known input. The code ships in the generated plugin libs, so rebuild them, refresh the tracked .claude/scripts mirrors (pnpm refresh:runtime, which a sandboxed session hands to the user) and bump the maestro plugin version by one patch. Out of scope: the truncated sha256 uses in manager-approval.ts and worker-runtime.ts, which 307 deliberately left alone.

## Acceptance criteria

- [ ] hashAgentBody returns the same full hex digest as before for the same input, pinned by a test against a known value
- [ ] agent-fork-record.ts no longer calls createHash itself; it imports sha256 from shared-stamp.ts, and has no unused node:crypto import
- [ ] plugins/maestro/scripts/lib/maestro-agent-fork.cjs and maestro-agent-sync.cjs are regenerated and their .claude/scripts mirrors match (test/core/parity.test.ts passes)
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped by one patch
- [ ] The full verification is green at the landing

## Touched surfaces

- apps/maestro/src/core/agent-fork-record.ts
- apps/maestro test for agent-fork-record (existing or new)
- plugins/maestro/scripts/lib/maestro-agent-fork.cjs, maestro-agent-sync.cjs (generated) and their .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with containerized-workers 213 (libs, plugin.json) and host-workers 300/304 (plugin.json): whoever merges second rebases and takes the next patch

## Blocked by

None — can start immediately
