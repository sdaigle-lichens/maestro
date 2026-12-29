# The secret scan (`secret_scan`)

An optional git `pre-commit` hook that refuses a commit whose staged content looks like a credential
(well-known key and token shapes, and forbidden file names such as private keys). It prints the file, line
and rule, never the value. The setting is `secret_scan` in `.claude/maestro.json` (`true`, `false`, or
absent). The desktop app follows the same setting and never asks.

## The question

Ask it only in an interactive session, once: on an install, or on the first update whose summary has
`secretScan.setting` `null`. **One `AskUserQuestion`**:

*"Add Maestro's secret scan to this repository's commits? A git pre-commit hook refuses a commit that
stages something shaped like a credential. It does not cover commits made with `git commit --no-verify`,
merges, or commits a Docker worker's landing makes with hooks off."*

Options: `Yes (Recommended)`, `No`. Pass the answer to the installer as `--secret-scan on` or
`--secret-scan off`; it records it and applies it in the same run. No answer, or a non-interactive run,
passes no flag: nothing is recorded and nothing is installed. To change it later, re-run the update with
the flag.

## What the installer does with it

- **On**: every install and update writes or refreshes the hook in the repository's own git hooks folder
  (`<git common dir>/hooks`, shared by every worktree of the clone): `maestro-secret-scan.mjs` (the
  scan, copied from the protected installed plugin only), `maestro-secret-scan.sh` (the runner) and
  `pre-commit`. Each carries the plugin version; an older plugin never replaces a newer installed scan.
  The runner uses `node` from `PATH`, else the node recorded at install time, and refuses the commit
  with a message when neither works.
- **Off**: nothing is written. A hook already installed stays; the output says so and gives the `rm -f`
  command that removes it.
- **Skipped, with one reason line**: no git repository, an unwritable hooks folder, no protected plugin
  copy, a Docker worker's container. The rest of the install still succeeds.
- **The project's own hook**: a `pre-commit` that is not Maestro's, or a `core.hooksPath` setting, is
  never changed. The scan copy is still written, and the output gives one line to add to the user's own
  hook; that line also works from a linked worktree, and lets a commit through with a notice when the
  clone has no scan copy.
- The allowlist of harmless findings is `.githooks/secret-scan-allowlist.json` in the project, a JSON
  array of `{ "file", "rule", "reason" }`.

## The first scan

On a fresh install of the hook the installer scans every committed file once and lists any findings
(`file:line: rule`, never the value). Findings never stop the install. Relay them, then:

- **A real secret** is the owner's to replace: tell the user to have the credential revoked and reissued,
  and remove it from the file. Never print or copy the value.
- **A harmless match** (a test fixture, an example) goes in the allowlist **only with the user's
  agreement**, as its exact file and rule with a reason.

## Summary fields

- Install and update: `secretScan` is `{ setting, state, lines, findings, hooksDir, userHookLine }`.
  `setting` is `true`, `false` or `null`; `state` is `unset`, `off`, `off-installed`, `skipped`,
  `installed`, `refreshed` or `current`. Relay every entry of `lines` as printed.
- Uninstall: `secretScanRemoved` (the files removed) and `secretScanLines` (relay as printed). Every
  uninstall level removes the hook and scan copy only when they are Maestro's, for the whole repository,
  and keeps the allowlist.

When the setting is on but the clone has no scan copy, the run-start check prints one line with the
command to run; it never blocks.
