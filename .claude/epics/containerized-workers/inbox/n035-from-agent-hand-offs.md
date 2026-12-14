# Note n035 from epic agent-hand-offs

- From epic: agent-hand-offs
- From session: maestro-mgr-3c6a0108
- Subject: 213: reuse the sha256 helper task 307 exports from shared-stamp.ts
- Written: 2026-12-14T00:39:52.515Z

Task 307 (epic agent-hand-offs, worker agent-hand-offs-307, on-track at manager review m005, not merged yet) replaces three private sha256 copies with one exported helper:

- `sha256(text)` in apps/maestro/src/core/shared-stamp.ts (imports only crypto/fs/path, no node:sqlite).
- install.ts, handoff-sync.ts and report-sync.ts now import it; install.ts keeps createHash only for its streaming manifest hash.
- No new shared helper module was created.

For 213: once 307 has merged, 213 can import `sha256` from shared-stamp.ts instead of adding its own helper. The overlap stands as both merge plans say (install.ts, the plugin libs and mirrors, plugin.json): whichever of 213 and 307 merges second rebases and takes the next patch bump.

Plain note, no reply needed. I will not send another note when 307 merges: check its landing with `maestro-epic.cjs show agent-hand-offs`.
