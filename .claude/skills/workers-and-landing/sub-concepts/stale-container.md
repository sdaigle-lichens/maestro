# A container with a stale view

The host replaces shared files by rename, and a running container can keep showing the old content
(`viewIsStale`). So what a container must read fresh is written as a new file. Approval records follow the same
idea: [Approval records](approval-records.md), "Numbered record files".

## Merge turn and test record (`385`, `merge-turn-files.ts`)

The files sit beside an epic's or task scope's `state.json`. The module uses `fs`/`path` only and never imports
`epics.ts`. The launcher makes both folders for every scope before a container starts (`ensureScopeTurnDirs`,
beside `stampSharedFiles`).

- **Turn:** `.merge-turns/<seq>-<task>-<base>`, tombstone `<seq>-<task>-released`; empty files, the name is the
  data. On the host, under the state lock, `claimMergeTurn` writes a turn file, and `releaseMergeTurn` and
  `finishWorker` a tombstone, besides `state.json`. `seq` is max+1 of the names present, never a clock; older
  names are pruned.
- **Reading a turn:** on a stale view `mergeTurnOf` reads only the newest valid turn file, never `state.json`.
  None, a tombstone, or two names with the same newest `seq` is no turn (fail closed). Host commands read
  `state.json` only.
- **Test record:** a stale container's `tested` writes `.tested/<task>.json` instead of `state.json`
  (`testRecordGoesToFile` says which, for the output line). `readTestRecord` reads that file only for a task
  whose merge runtime is docker (no-follow, single-link regular file, 64 KB cap, `task` must match), preferring
  the record on the branch tip, then the newer one.

## Shared text (`391`, `shared-stamp.ts`)

Every stamp in `.stamps/` carries the text it names. On a stale view `readCurrentShared` reads the one stamp's
copy, only when its sha256 gives the stamp's name.

- **Works with no restart:** `done` (the tracker and its own task file), `report`'s tracker read,
  `post-mortem-add` and `approval-request --unreachable` (under the epic lock).
- **Refuses** with `out of date in this container` and writes nothing: no stamp copy, several stamps, an empty
  older stamp, a mismatched or oversized copy, and every other writer.
- **`--resume` is needed only for** `sync`, `mark-merged`, `land-result`, the task-file `post-mortem`, other
  epic state writes, a task file edited by hand and not yet synced, or a host plugin from before `391`.
