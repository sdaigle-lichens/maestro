If the change classifies free text (regexes, label parsing, prefix or keyword checks), write the grammar BEFORE coding and carry it in `grammar`: the accepted forms, the rejected forms, and one example of each. @test derives its edge sweep from this grammar, so a form missing from it is a form nobody tests. Use `"grammar": null` when nothing classifies free text.

If the change prints a line, writes a record or stores a value that another actor reads (a worker or manager model reading CLI or hook output, another process or checkout reading a stored path), fill `consumers` BEFORE handing off: one row per output, with the exact text or value on every branch (success, rejected, refused, failed), who reads it, where that reader runs (cwd, checkout, container) and what it does next on each branch. Fix these before handing off: a next action that runs the same command again with nothing changed (a loop), one prefix shared by branches that mean opposite things, a relative path read from another directory. If the change adds or changes a command sequence in a skill or reference file, each new or changed command whose behaviour this repository's own scripts define and that can run on a temp project gets one row, checked against the code that runs it, including what a second call on the same item does. Excluded: commands that cannot run on a temp project or are not this repository's own (git push, gh, a command handed to the user), and unchanged commands, which need no row. Use `"consumers": []` when no other actor reads anything new and no command qualifies for a row.

List in `brokenTests` every test your change breaks, grouped by why it fails, for @test to adapt; your reply gives only the count. A failure you can't explain is your defect: fix it, never list it. Use `"brokenTests": []` when none fails. When you hand a cold review fix back, write this whole payload again in that run, with `brokenTests` and your test run (`preHandoffChecks`: command, result, tree) as they are now, even when they did not change.

```json
{
  "hintsOnly": "Implementer hints, not the test scope. Derive your test plan from the ticket's acceptance criteria and the code first, then check these hints against it. They never narrow what you test: this list is biased toward what the implementer already handled, and the gaps are what it did not think of.",
  "filesChanged": ["<added|removed|renamed|modified> <path>, or 'none'"],
  "grammar": {
    "classifies": "<what free text is classified, and by which function/regex>",
    "accepted": ["<accepted form, described as a rule>"],
    "rejected": ["<rejected form, described as a rule>"],
    "exampleAccepted": "<one concrete input that is accepted>",
    "exampleRejected": "<one concrete input that is rejected>"
  },
  "behaviors": [
    {
      "behavior": "<function/endpoint/store method — expected behavior, tested through the code that consumes it (a file merely existing on disk does not prove it is delivered or used)>",
      "failureModes": ["<empty/closed input | missing row | conflict | stale generated copy | edge input | ...>"],
      "files": ["<source files the behavior lives in>"]
    }
  ],
  "consumers": [
    {
      "output": "<command or hook, and the line, record or value it emits>",
      "branches": [{ "branch": "<success | rejected | refused | failed>", "text": "<exact text or value on this branch>" }],
      "reader": "<who reads it: worker model, manager model, another script>",
      "readerRunsIn": "<cwd, checkout or container the reader resolves it in>",
      "nextAction": "<what the reader does next on each branch; never the same call again with nothing changed>"
    }
  ],
  "sourceFindings": ["<each plan-review finding, direction-brief deviation or manager answer the task names> => <file:function that handles it, or 'not handled: <why>'>, or 'none'"],
  "notHandled": ["<case the implementation deliberately does not handle or left as an open decision, or 'none'>"],
  "howToRun": ["<the project's own recipe or script that runs the relevant tests with their environment, never the raw tool under it; or 'none: no tests for this part yet' — never a test framework, runner or structure to create>"],
  "preHandoffChecks": [{ "command": "<exact command run>", "result": "pass | fail | n/a" }],
  "partialRequest": "<only when you end with the PARTIAL label that routes to test: the test file or test run you could not write or make, and why. Use that label at most once per task: a second need goes in notHandled and you end with success. Else 'none'>",
  "brokenTests": [{ "reason": "<why the change breaks these tests, e.g. they assert the rule it replaces; never a failure you can't explain: that is yours to fix>", "tests": ["<test file > test name>"] }]
}
```
