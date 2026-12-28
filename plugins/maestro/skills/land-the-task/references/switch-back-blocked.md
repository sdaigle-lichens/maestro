# When `switch-back` does not switch

Read from `land-the-task` (step 8) when `switch-back` prints `FAILED`, `SANDBOX-BLOCKED` or `STOPPED PARTWAY`. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

`switch-back` refuses, changing nothing, while tracked changes remain. It checks first that every path the switch rewrites is writable, and never overwrites a
local file git does not track, ignored ones included: the switch stops with `FAILED`, changes nothing
and names what is in the way.

## A local file in the way

Also one git names when the user runs the printed command:

| Case | Ask |
| --- | --- |
| In an epic with a live manager (`of` prints a slug, and its manager is in `ListAgents`) | The manager: one short `SendMessage` naming the task and each file; wait for the answer |
| Outside an epic, or no live manager | The user |

Only move or rename the file to a free name (check nothing exists there, use `mv -n`); never delete or
overwrite it. Then run `switch-back` again and report what moved where to whoever answered. The
manager's answer covers only that file, never a commit, merge or push.

## Blocked or stopped

On `SANDBOX-BLOCKED`, or a `FAILED` naming no file, it prints the exact
`! git -C <ROOT> switch --no-overwrite-ignore <default>`: give it to the user unchanged and wait. On
`STOPPED PARTWAY` it prints `! git -C <ROOT> status`: give the user that and leave how to finish to
them. Never suggest `switch --discard-changes` or `--force` (they delete uncommitted changes and
overwrite ignored files), and never switch by hand after any of these.
