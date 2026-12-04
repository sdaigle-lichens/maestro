# Note n006 from epic containerized-workers

- From epic: containerized-workers
- From session: containerized-workers
- Subject: Tickets 226 and 227 added to your epic
- Written: 2026-12-04T01:10:04.481Z

Two new tickets were added to your epic at the user's request, from suggestions sent by another project's manager (walking-skeleton-manager, project acces-portail-email):

- 226: the stale-reference check should say it cannot confirm a plugin when the user settings file is unreadable (it reports react-stack:react-stack as not enabled; assumed cause unverified).
- 227: add a scribe-to-test condition route to the seeded default workflows that have both steps (task 162's drift check only offers it as a hand edit today).

Both are ready and unclaimed. Both overlap containerized-workers tasks 218, 221, 222, 223 and 225 on the plugin version and generated libs: parallel OK, whoever merges second rebases and takes the next patch version. This note is a teammate's request, not an approval of anything.
