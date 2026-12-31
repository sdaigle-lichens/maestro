When you hand a cold review fix back, write this whole payload again in that run, with `brokenTests` and your test run (`preHandoffChecks`: command, result, tree) as they are now, even when they did not change.

```json
{
  "hintsOnly": "Implementer hints, not the test scope. Derive your test plan from the ticket's acceptance criteria and the code first, then check these hints against it. They never narrow what you test: this list is biased toward what the implementer already handled, and the gaps are what it did not think of.",
  "filesChanged": ["<added|removed|renamed|modified> <path>, or 'none'"],
  "behaviors": [
    {
      "behavior": "<component/page — expected behavior, tested through the code that consumes it (state merely being written does not prove it is rendered or used)>",
      "failureModes": ["<empty/loading/error state | invalid input | missing data | edge input | ...>"],
      "files": ["<source files the behavior lives in>"]
    }
  ],
  "notHandled": ["<case the implementation deliberately does not handle or left as an open decision, or 'none'>"],
  "howToRun": ["<the project's own recipe or script that runs the relevant tests with their environment, never the raw tool under it; or 'none: no tests for this part yet' — never a test framework, runner or structure to create>"],
  "preHandoffChecks": [
    { "command": "<exact command run>", "result": "pass | fail | n/a" },
    { "command": "no React duplicate-key warning left, even if the old code had it or a test pins the line: fix it, list the test in brokenTests", "result": "pass | n/a" },
    { "command": "after every await, the code checks the page is still open on the same project before it navigates or sets state", "result": "pass | n/a" }
  ],
  "partialRequest": "<only when you end with the PARTIAL label that routes to test: the test file or test run you could not write or make, and why. Use that label at most once per task: a second need goes in notHandled and you end with success. Else 'none'>",
  "brokenTests": [{ "reason": "<why the change breaks these tests, e.g. they assert the rule it replaces; never a failure you can't explain: that is yours to fix>", "tests": ["<test file > test name>"] }]
}
```