// The one descriptor check for reading a file a session can write (`364`): open it without following a
// final link, then confirm on THAT descriptor that it is a regular file with exactly one link. A swap of the
// path after the open cannot change what the descriptor reads; a hard link to a file elsewhere (a second
// name for bytes the caller never meant to read) is refused by the link count.
//
// Only the descriptor half. Each caller keeps its own path walk (`report-reconcile.ts`'s `linkOnPath`,
// `manager-menu.ts`'s pre-open `lstat`, same-inode and real-parent checks), its own result shape, size cap
// and exclusions. Not used by `gate-project.ts`'s `readOwnConfigText` (it also opens non-blocking) or the
// `worktree-footprint.ts` pinned-folder acts (they open relative to a pinned folder): those stay their own.

import fs from "node:fs";

/** Why `openCheckedFile` refused: the open failed, the descriptor is not a regular file, or it has another link. */
export type DescriptorRefusal = "open" | "not-regular" | "links";

export type CheckedFile =
  | { ok: true; fd: number; stat: fs.Stats }
  | { ok: false; refused: "open"; error: unknown }
  | { ok: false; refused: "not-regular" | "links" };

/**
 * Open `file` read-only with `O_NOFOLLOW` (where the platform has it) and `fstat` the descriptor: a regular
 * file with `nlink === 1` is `ok`, and the CALLER closes `fd`. Any refusal has already closed it. A failed
 * open is a value (`refused: "open"`, with the error); a failed `fstat` closes the descriptor and throws, so a
 * caller that does not catch fails as it did before the check was shared.
 */
export function openCheckedFile(file: string): CheckedFile {
  let fd: number;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  } catch (error) {
    return { ok: false, refused: "open", error };
  }
  let keep = false;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return { ok: false, refused: "not-regular" };
    if (stat.nlink !== 1) return { ok: false, refused: "links" };
    keep = true;
    return { ok: true, fd, stat };
  } finally {
    if (!keep) fs.closeSync(fd);
  }
}
