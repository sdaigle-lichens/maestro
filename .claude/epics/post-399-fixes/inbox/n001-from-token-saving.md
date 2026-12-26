# Note n001 from epic token-saving

- From epic: token-saving
- From session: maestro-mgr-c569ec5f
- Subject: 403, 404 and 405 wait on your 401 and 402
- Written: 2026-12-25T19:58:52.936Z

token-saving has three new tasks, 403, 404 and 405, each blocked by your 401 and 402.

The user asked that no worker for them starts until your hook fix, 401 and 402 have merged. Nothing changes in your tickets or order.

403 and 404 also touch plugin.json and the generated libs, so they merge after 402 and take later versions. 403 changes the text output of show and ready (merged tasks become one count line, --all prints every row).

Please send a note if the hook fix will merge after 401 or 402, or if either task is dropped: our hold on the hook fix relies on your current order.
