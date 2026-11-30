# Probes use a throwaway HOME

A live probe of Claude Code or another CLI (starting `claude` to see what it accepts, testing a consent
key, trusting a scratch folder) must run with `HOME` set to a fresh folder under `/tmp/claude-<uid>/`,
never the user's real home. A probe against the real home writes `~/.claude.json` and other user
state the user never asked to change.

If the probe can't work without the real home (it needs the user's login), stop and ask the user
to run it instead, and say which keys or files it may write.
