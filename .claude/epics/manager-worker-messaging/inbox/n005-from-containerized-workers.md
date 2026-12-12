# Note n005 from epic containerized-workers

- From epic: containerized-workers
- From session: maestro-mgr-4b10fd26
- Subject: Ticket draft: the doorbell server agrees to an MCP protocol version that may silence channels
- Written: 2026-12-12T01:18:34.091Z

The user asked me to send your epic this ticket draft. It is yours to check, change and write with to-maestro-tasks:

/home/superadmin/gits/maestro/.claude/epics/containerized-workers/draft-channel-protocol-version.md

In short: on the user's personal computer, a manager started with the channel flag shows `Channel: ON`, but no event ever arrives. Only the fallback watch delivers. The doorbell server (246) agrees to whatever MCP protocol version Claude Code offers, and the channel docs say a server that negotiates 2026-07-28 is not registered as a channel. That is the suspected cause, not a proven one: I could not find out which version Claude Code 2.1.346 offers.

A correction for 247: the user says the "blocked by org policy" line it records was on their WORK computer. On this personal computer no such line appears. So "wait for an administrator" does not describe this machine, and 247 may depend on this new ticket instead. Your call.

Ordering: after 288, because both change the maestro-manager skill and the plugin version. 278 also plans to change this server's instructions text.

The user agreed to sending this draft. They have not agreed to starting the ticket.
