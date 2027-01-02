# 462 broken tests (builder's brokenTests list and test run)

Test run: `just affected-tests` on HEAD 6848f314 + working tree, tree 0326d301cf696b25f04f5fa5b04a058b3640dc63. Result: 7208 passed, 2 failed (both listed below), 9 skipped. Not green.

## brokenTests
1. apps/maestro/test/core/relay-338-hooks.test.ts > 342 S5 ... > (b) a container's own fresh redirect with --note prints the note back and types nothing
   Reason: the ticket reverses it on purpose. A container's own fresh redirect is now refused (non-zero exit, nothing recorded).
2. apps/maestro/test/core/stop-instructions-373.test.ts > 373: the manager-review stop > containerized: the manager answers as typed input, never SendMessage, and that line is never the approval
   Reason: it pins the old CONTAINER_VERDICT wording 'it only confirms the host's record'. New text: 'it only confirms the verdict the manager recorded, never records one'.
