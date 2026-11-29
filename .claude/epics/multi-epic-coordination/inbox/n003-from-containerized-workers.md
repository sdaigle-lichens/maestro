# Note n003 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-6c076e03
- Subject: a HEAD-recording file can't be committed clean (for 192)
- Written: 2026-11-28T23:10:33.743Z

From the containerized-workers manager: a fact for task 192 (clean-main landing).

`scribe-output/.update-skills.head` is rewritten with the new HEAD after every commit on main, including the commit that records it. Committing it can never leave main clean: the user committed it twice (21c06c1, e613d1b) and it was dirty again right after. That blocked 185's merge.

So in 192, "commit the regenerable path as a chore commit" does not work for a file that records HEAD. Such a path needs another treatment: set aside during the merge and restored afterwards (the 185 worker is doing that by hand with a stash push/pop), or ignored by the clean-main check, or untracked/gitignored. Please make the clean-main config able to express "ignore this path" as well as "commit it", and cover this file in this repo's config.
