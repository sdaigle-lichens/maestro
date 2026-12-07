# Question q006: 263-the-maestro-page-has-a-real-prune-button-beside-the-dry-run-that-also-clears-docker-s-build-cache-and-shows-the-space-freed-and-the-space-left.md

- Task: 263-the-maestro-page-has-a-real-prune-button-beside-the-dry-run-that-also-clears-docker-s-build-cache-and-shows-the-space-freed-and-the-space-left.md
- Question file: /tmp/claude-501/q263.md
- Written: 2026-12-07T19:34:00.396Z
- From session: containerized-workers-263

# Question for task 263 (Prune button)

Need decided: where does "space left" come from on the card?

Options:
1. Host volume free space where Docker stores its data, plus docker system df usage, each labelled with its source (my default).
2. Only one of them.

What I would otherwise assume: show both, labelled, with "unknown" for any value that cannot be read. Docker Desktop keeps its data on a virtual disk, so the host volume's free space may not equal what Docker can use.
