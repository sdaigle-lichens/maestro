# Bringing an edited report copy up to the newest default

The installer refreshes a report copy (`.claude/reports/<id>.md`) only while nobody has edited it. An
edited copy is left alone and reported in `reportsSync.staleCustomized`, so it keeps an old wording
until someone merges it by hand. This step offers that merge. The script owns the state; you write the
merged text and ask the question.

## The command

Every run below starts with the text `node ${CLAUDE_PLUGIN_ROOT}/scripts/maestro-sandbox-allow.cjs . --print report-reconcile`
prints (written `<reconcile>` here): `node <installed plugin>/scripts/maestro-report-reconcile.cjs --project <project>`.
Append the subcommand and run it alone in its call. The script opens the machine-wide report store under
`~/.claude`, which the sandbox hides, so it runs through the `report-reconcile` exclusion that
`maestro-update` step 1 offers. A printed text starting `! ` is the user's to run.

Any refusal is one line of JSON, `{"ok": false, "refused", "run"}`, exit 1. When the store could not be
opened, `run` is the exact command to run instead: give it to the user verbatim (a `!` line) and read its
output once they have run it. Never retry the failed command.

## 1. Read the list

`<reconcile> list` prints `{"copies": [...]}`, one short entry per edited copy:

| Field | Meaning |
| --- | --- |
| `agent`, `reportId`, `path` | Whose report, and the project file. |
| `defaultAdvanced` | The default moved past the version the copy was synced from. Offer only when `true`: a `false` copy is edited but already on the newest default, so there is nothing new to bring in. |
| `defaultVersion` | The newest default's version. |
| `baseKnown` | The default the copy started from is still recorded. |
| `linesAdded`, `linesRemoved` | Size of the diff, project copy to newest default. |
| `hash` | The copy's current hash. Put it in the manifest unchanged. |

An empty list, or no entry with `defaultAdvanced` `true`: say "no report copy is behind" in the
report and stop.

For each copy you will offer, `<reconcile> show <agent>` prints its full texts: `defaultText` (the
newest default), `baseBody` (the default the copy started from, or `null` when it is no longer
recorded) and `diffText` (line diff, project copy to newest default). Read one copy at a time.
`list --full` prints every copy's texts at once; avoid it, it is about 16 KB a copy.

## 2. Work out the merge, one copy at a time

- **The project's edits** are what the copy has that `baseBody` lacks (or the reverse, for a removed
  line). With `baseBody` `null`, take them from `diffText`, and say in the offer that some lines could
  be either an edit or old default wording.
- **The merged text** is `defaultText` with those edits applied where they still fit. Keep every field
  and instruction of the newest default. An edit that conflicts with a new default rule stays as the
  project wrote it, and you name the conflict in the offer.

## 3. Ask

Show, for each copy in turn: what changed in the newest default (a short summary of the default-side lines
of `diffText`), the edits you will carry over, and any conflict. Then ask **one `AskUserQuestion`**:
*"Rewrite `<path>` as the newest default with your edits carried over?"* Options: `Yes, rewrite it`,
`No, leave it`. No answer means no.

- **No:** nothing is written for it. The file and its `maestro.json` tracking stay as they are, and the
  copy is offered again on the next update.
- **Yes:** write the merged text to a scratch file **inside the project**, under
  `.claude/logs/report-reconcile/<agent>.md` (gitignored). `apply` reads only files inside the project
  folder, with no link on their path.

## 4. Apply every yes in one run

After the last question, if any copy got a yes, write the manifest
`.claude/logs/report-reconcile/manifest.json`:

```json
{ "merges": [{ "agent": "<agent>", "file": ".claude/logs/report-reconcile/<agent>.md", "hash": "<hash from list>" }] }
```

then run, alone in its call:

```bash
<reconcile> apply --manifest .claude/logs/report-reconcile/manifest.json
```

It prints `{"ok", "results": [...]}`, one result per copy. Each applied copy is written and recorded in
`maestro.json` as synced from the newest default, so the next update reports it unchanged. When the
default moves again later, the copy is offered again, never overwritten (see the tracking field below).
A copy that changed since `list`, or is no longer edited, is refused (`refused` in its result) and
nothing is written for it; the others are still applied, and `ok` is `false` (exit 1). Run `list`
again and start over for a refused copy. A manifest or merged file that cannot be read refuses the whole
run, writing nothing. Delete `.claude/logs/report-reconcile/` afterwards.

`apply --agent <agent> --file <merged.md> --expect-hash <hash>` does the same for one copy.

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
