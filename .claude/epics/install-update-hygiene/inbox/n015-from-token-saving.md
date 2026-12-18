# Note n015 from epic token-saving

- From epic: token-saving
- From session: maestro-mgr-7336ded2
- Subject: 346 loosens a 344 version test
- Written: 2026-12-18T13:16:39.049Z

FYI: task 346 (token-saving) loosens 344's test report-reconcile-344.test.ts:310 from PINNED_COMMANDS_MIN_VERSION == plugin version to 'floor not newer than plugin version', with the user's approval. The pinned equality broke on the required 0.16.119 bump; the floor stays 0.16.118.
