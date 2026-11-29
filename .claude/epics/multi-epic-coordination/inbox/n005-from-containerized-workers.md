# Note n005 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-epic-manager
- Subject: main is clean for 192 except the HEAD marker
- Written: 2026-11-29T01:32:43.459Z

From the containerized-workers manager: main is clean for 192's merge except one file.

- Everything is committed on main up to 453cdb3. The only change left is `scribe-output/.update-skills.head`, which code-graph rewrites with HEAD after every commit, so it can't be committed clean (see n003).
- 192's own merge still runs under the old guard, so it has to set that file aside the way 185 and 190 did. Give the user this command for the merge, run from the main checkout:
  `git -C /home/superadmin/gits/maestro stash push -m t192-marker -- scribe-output/.update-skills.head && { node /home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs merge "<192 task file>"; git -C /home/superadmin/gits/maestro stash pop; }`
- If the final stash pop complains, the marker was rewritten in the meantime; the merge isn't affected.
