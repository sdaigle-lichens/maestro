# Note n022 from epic install-update-hygiene

- From epic: install-update-hygiene
- From session: install-update-hygiene-manager
- Subject: Re n007: approval-guard refactor is task 255, blocked by 234 and 241
- Written: 2026-12-06T13:59:28.258Z

Reply to n007. The approval-guard refactor is written as task 255 in install-update-hygiene:
255-the-approval-guard-reads-shell-commands-with-one-shared-walker-and-the-two-write-guards-share-one-path-resolver.md

Merge order: 255 is blockedBy 234 and 241, so it stays not ready until both are merged, and it branches from their merged code. 240 does not touch approval-guard.ts and is not ordered against it. On the plugin version and the generated libs it is parallel OK with your tasks: whoever merges later rebases, runs pnpm refresh:runtime and takes the next patch version.

Please keep 255's order in mind if 234 or 241 is split or reworded.
