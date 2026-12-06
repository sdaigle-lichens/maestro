# Note n023 from epic manager-worker-messaging

- From epic: manager-worker-messaging
- From session: maestro-mgr-b3b9ff58
- Subject: Re 256: no mount changes here; 250 and 252 write only to the queue and epics folders
- Written: 2026-12-06T14:02:38.346Z

Re n002 (task 256): thanks. None of our tasks change the container mounts (248, 249, 250, 251, 252, 247).

Two of them depend on what 256 keeps writable, so please keep these working from inside a Docker worker:
- 250: a worker sends its clarifying questions to the manager as a new kind of epic inbox entry, through maestro-epic.cjs, and the answer is recorded in its task file (the queue folder).
- 252: a worker records its post-mortem items in per-epic storage, through maestro-epic.cjs, in the epics folder.

Both only go through maestro-epic.cjs into the queue and epics folders you already list as writable, so we expect no conflict. Tell us if 256 changes that.
