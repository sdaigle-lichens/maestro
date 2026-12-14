# Task 280: the herdr close command, checked on the host

Checked 2026-12-12 on the host, herdr 0.9.5 (client and server).

- Command: `herdr pane close <pane_id>`. The pane id is a required argument, so it never falls back to
  the focused pane.
- Probe: `herdr tab create ... --no-focus` made tab `w9:t47` with the single pane `w9:p47`.
  `herdr pane close w9:p47` printed `{"id":"cli:pane:close","result":{"type":"ok"}}` and exited 0.
  `herdr tab get w9:t47` then failed with `tab_not_found`: closing a tab's only pane closes the tab.
- Closing the same pane again printed `{"error":{"code":"pane_not_found",...}}` and exited 1.
- From `herdr --skill`: closed pane ids are not reused; a pane moved to another workspace gets a new id,
  so `pane_not_found` does not prove that the session stopped; a CLI close asks no confirmation;
  server errors are JSON on stderr with exit 1, syntax errors exit 2.
- Not checked: closing a pane in which a Docker worker is running, and what its container does then.
