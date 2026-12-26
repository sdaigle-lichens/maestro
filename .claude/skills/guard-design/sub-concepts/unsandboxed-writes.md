# Unsandboxed writes and reads in worker-writable folders (`310`, `387`)

Prepare (`worker-worktree`), host epic commands, the render and the installer run unsandboxed and touch folders a worker may have changed. A per-component check followed by an act by path is a time-of-check/time-of-use race: a worker swaps a parent folder for a link between the two. So the check does not carry the safety; the descriptor-pinned act does. The text a worker wrote is not judged, only where the act lands.

## Rules

- **Act through descriptors.** Use `no-follow-fs.ts`. Open each folder no-follow, confirm it by reading its descriptor's path (`/proc/self/fd`) against the real path of the worktree's parent plus its basename, and act through `/proc/self/fd/<fd>/<name>`. Never `fs.cpSync`, a recursive `rmSync`, or `writeFileSync` by path inside the worktree.
- **Confirm a file by device and inode** (re-check its pinned folder, compare the entry with the descriptor), not by the file's own `/proc/self/fd` readlink: Docker Desktop's virtiofs names a file it just created by its backing path (`/run/host_virtiofs/...`), so that readlink refused every new file a Docker prepare made (`329`).
- **Remove a single file or link with `unlink`, never `fs.rmSync`** (`317`). The macOS host's Node threw EISDIR on `rmSync` of a symlink to a folder; `unlinkEntry` uses `fs.unlinkSync`, which never follows a link.
- **Refuse hard links.** A file must have one link (`nlink === 1`), or a worker can write through a second name.
- **Copies are exclusive.** `O_EXCL` on every copy, so an existing target is never followed or overwritten. A file opens without truncation.
- **Refuse, never follow.** A link at any level, or a `.git` naming another admin folder, ends the run NOT ready with the path named. Nothing is written after the first refusal.
- **Git paths come from outside the worktree.** The admin folder is found from the main checkout by its `gitdir` back-pointer (`worktreeAdminFor`). `maestro-advance-branch.cjs` keeps its own copy of that resolution on purpose: the excluded helper must be self-contained, so it names no other script ([row 7](pinned-runs.md)).

## Bypasses closed here

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 8 | A worker-writable folder swapped for a link after a per-component check, so a write, copy or removal by path lands outside the worktree (prepare) | The rules above. | `no-follow-fs.ts` (`310`, `387`) |
| 38 | A sandbox-excluded `report-reconcile` apply that writes `.claude/reports/<id>.md` and `.claude/maestro.json` by path, so a link or a second hard link on either target lands the write elsewhere, or its manifest and merged files are read through a link or a `.git` folder | Refuse before any write: a link on the path, a non-regular file or `nlink > 1` on either target. Inputs are read only inside the project (no link, no `.git`, one link, at most 1 MiB). The check-then-write gap is the accepted `310` race. | `unsafeWriteTarget`, `readProjectTextFile`, `openCheckedFile` (`344`, `364`) |
| 40 | A review file in the task folder that is a link, or swapped for one between the check and the open, so the OS opens a file the worker chose outside the folder (`269` cold review C2, C2b) | Open only a regular single-link file with `O_NOFOLLOW`, confirm it by `fstat` (same inode and device), and re-check the parent folders after the open. The OS is handed an app-owned copy made through that descriptor, never the worker's path. | `openCheckedFile` (behind `withSafeReviewFd`), `copyReviewFile`, `latestReviewFile` (`269`, `364`) |
| 41 | A host write into a worker-writable epic or task-scope folder, or a shared-stamp write, followed a link a worker planted there. The folders: `.verdicts`, `.answers`, `.merge-turns`, the inbox, `.stamps` in epics, task scopes and the tracker, the state lock and its owner file, and the `.tested` `.gitignore` | Each host write goes through `no-follow-fs.ts` with the scope folder (or the stamped file's folder) as root: every folder from root down is checked no-follow. A symlink or hard link is refused with a message naming the path (`withLinkAdvice`). A link that is only replaced (rename over) is not refused: removing a link changes nothing at its target. Not covered: `state.json`, inbox entries and review or question body reads still go by path; `nextInboxId` and the turn sequence still count planted names; the container-only `stampsOf` and `isFreshShared` twin in `maestro-tasks.cjs`; `writeTestedFile`, which is container-side. | `no-follow-fs.ts` (`387`); `shared-stamp.ts`, `merge-turn-files.ts`, `epics.ts` |
| 42 | A `maestro.json` instance or agent name, or an `agent-forks.json` key, holding `..` or `/`, so the unsandboxed render's generated-agent sync writes or deletes files outside the project | Senders and orphan keys must pass `isPlainName`. Every write and delete must resolve under `.claude/agents` or `.claude/handoffs`; anything else is skipped and reported in `problems`. | `handoffRel`, `confinedPath`, `linkedOnPath` in `generated-agents.ts` (`351`) |

## Accepted limits

| Limit | Why it stays |
| --- | --- |
| macOS has no `/proc`, so each act goes by path. A device/inode comparison narrows the race but does not close it (`310`) | Use a Docker worker where it matters. |
| The folders ABOVE the worktree are trusted: the expected path is `realpath(dirname(wt))+basename(wt)`, so a worker that can rename the worktrees' parent is not defended against (`310`) | The same assumption as row 7. |
| Sources in main are read by path, so a host worker can stage only content it can already read (`310`) | Host workers are not isolated ([probe record](host-worker-probe.md)). |
| Filter drivers set in a worktree's `config.worktree` (when `extensions.worktreeConfig` is on) are not neutralised by the `-c` flags (`310`) | Follow-up, not fixed. |
| The installer writes by path, so a link swapped in between its check and its write can redirect the write | Follow-up; a Docker worker is the isolation for this (`289`) |
| The unsandboxed launcher writes a `launch-failed` entry as `inbox/fNNN-<task>.md` by path, with `wx` (never overwrites), the same accepted pattern as its `addWorker` state write | Accepted (`355`); `writeLaunchFailed` in `epics.ts` |
