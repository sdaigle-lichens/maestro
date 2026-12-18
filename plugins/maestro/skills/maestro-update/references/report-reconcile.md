# Bringing an edited report copy up to the newest default

The installer refreshes a report copy (`.claude/reports/<id>.md`) only while nobody has edited it. An
edited copy is left alone and reported in `reportsSync.staleCustomized`, so it keeps an old wording
until someone merges it by hand. This step offers that merge. The script owns the state; you write the
merged text and ask the question.

## 1. Read the list

`node .claude/scripts/maestro-report-reconcile.cjs list` prints
`{"copies": [...]}`, one entry per edited copy:

| Field | Meaning |
| --- | --- |
| `agent`, `reportId`, `path` | Whose report, and the project file. |
| `defaultAdvanced` | The default moved past the version the copy was synced from. Offer only when `true`: a `false` copy is edited but already on the newest default, so there is nothing new to bring in. |
| `defaultText`, `defaultVersion` | The newest default. |
| `baseBody` | The default the copy started from, or `null` when it is no longer recorded. |
| `diffText` | Line diff, project copy to newest default. |
| `hash` | The copy's current hash. Pass it back to `apply` unchanged. |

An empty list, or no entry with `defaultAdvanced` `true`: say "no report copy is behind" in the
report and stop.

## 2. Work out the merge, one copy at a time

- **The project's edits** are what the copy has that `baseBody` lacks (or the reverse, for a removed
  line). With `baseBody` `null`, take them from `diffText`, and say in the offer that some lines could
  be either an edit or old default wording.
- **The merged text** is `defaultText` with those edits applied where they still fit. Keep every field
  and instruction of the newest default. An edit that conflicts with a new default rule stays as the
  project wrote it, and you name the conflict in the offer.

## 3. Ask

Show, for this one copy: what changed in the newest default (a short summary of the default-side lines
of `diffText`), the edits you will carry over, and any conflict. Then ask **one `AskUserQuestion`**:
*"Rewrite `<path>` as the newest default with your edits carried over?"* Options: `Yes, rewrite it`,
`No, leave it`. No answer means no.

- **No:** run nothing. The file and its `maestro.json` tracking stay as they are, and the copy is
  offered again on the next update.
- **Yes:** write the merged text to a scratch file outside the project (for example under `$TMPDIR`),
  then run, alone in its call:

  ```bash
  node .claude/scripts/maestro-report-reconcile.cjs apply --agent <agent> --file <scratch file> --expect-hash <hash>
  ```

  It writes the copy and records it in `maestro.json` as synced from the newest default, so the next
  update reports it unchanged. When the default moves again later, the copy is offered again, never
  overwritten (see the tracking field below). It
  exits 1 and writes nothing when the copy changed since `list` (run `list` again and start over for
  that copy) or is no longer edited. An `EPERM` is the sandbox: give the user the same command as a
  `!` line.

Then move to the next copy.

## The tracking field: `syncedFrom.baseHash`

`apply` records `reports.<agent>.syncedFrom` as `{ "version", "hash", "baseHash" }`: `version` is the
newest default's, `hash` is the merged copy's, and `baseHash` is the hash of the default text the merge
was built on. `baseHash` marks the copy as carrying project edits, so the installer never refreshes it
silently: once the default moves past `version` it is reported stale-customized and offered here again.
When the merged text is exactly the newest default, `baseHash` is left out and the copy is a plain
synced copy again. A `maestro.json` without `baseHash` (every entry written before this step existed)
reads exactly as before.

## Not covered

- The machine-wide report defaults store (`~/.claude/maestro-report-defaults.sqlite`). A row edited
  in the desktop app's `/templates` is the user's own default; this step never merges or rewrites it.
- A hand-authored override (a `reports` entry with no `syncedFrom`): the project owns it outright.
