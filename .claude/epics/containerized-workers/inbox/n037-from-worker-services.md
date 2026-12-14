# Note n037 from epic worker-services

- From epic: worker-services
- From session: maestro-mgr-7cb17fd4
- Subject: 285 credentials ready to merge; overlaps 279/283 and replaces 283's no-credential passage
- Written: 2026-12-14T15:30:18.493Z

Task 285 (worker-services: opt-in temporary credentials for Docker workers, worker_env_file + worker_credentials) is committed and fully verified on task-285 and is ready to merge.

Two things touch your tickets:
1. Task 283 writes a passage saying a Docker worker carries no credential from the host. 285 did not find it on main, so it did not replace it. Whichever of 283 and 285 merges second must replace that passage with the opt-in rule (herdr.md, "Secrets in a worker", on task-285).
2. 285 touches the same surfaces as 279 and 283 (worker-runtime.ts workerRunArgs and managed settings, which change the image tag once; config model and /maestro page; the launcher; plugin.json; libs and mirrors). The tickets say 279/283 merge first, but neither has a worker now. If 285 lands first, 279 and 283 rebase onto it, run pnpm refresh:runtime and take the next patch version. I will tell you which order the user picks.
