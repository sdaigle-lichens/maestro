# The shared decision

`src/core/sync-decision.ts` is `decideSync` and three types, plus three helpers the report and handoff syncs share (`trackingOf`, `knownTemplateHashes`, `writeAndRecord`; `331`). It has no `fs`, no imports
beyond its own types, and no knowledge of reports or agents.

```ts
decideSync({ tracking, localHash, hasTemplate, templateAdvanced, matchesKnownVersion }): SyncVerdict
```

`matchesKnownVersion` (`059`) is optional and defaults to `false`, so `agent-sync.ts`'s call site —
whose tracking is always `"tracked"`, never `"untracked"` — is unaffected by its addition.

## The branches, in order

The order is the contract, not an implementation detail — two of these positions carry meaning:

1. `tracking.kind === "detached"` → **`detached`**. First, so "the user owns this" outranks
   everything else. Never compared against the template, never touched, never reported.
2. `!hasTemplate` → **`no-template`**. Answered before anything is compared.
3. `localHash === null` → **`materialize`**.
4. `tracking.kind === "untracked"` → **`adopt`** if `matchesKnownVersion` is true, else
   **`unchanged`**. A file sits where the copy would go with nothing pointing at it. Treating it as
   unmodified-since-a-sync-that-never-happened would overwrite somebody else's file — unless the
   file's content matches a version of the template this caller actually shipped, in which case it
   almost certainly *is* an old copy of that template with no tracking entry (typically: a `--purge`
   uninstall deleted the config that tracked it, but the file itself was never deleted), and treating
   it as untouchable forever is the bug, not the fix. `matchesKnownVersion` is the caller's own
   answer to that question — `decideSync` does not compute it.
5. `localHash !== tracking.hash` → **`stale-customized`**. **Before** `templateAdvanced` is
   consulted. This is why a caller that wants to report "there is an update you can't take
   automatically" needs `templateAdvanced` carried alongside the verdict rather than inferred from
   it.
6. `templateAdvanced` is false → **`unchanged`**. Otherwise a copy whose `syncedFrom` has `baseHash` (a reconciled copy carrying project edits, `carriesEdits`) → **`stale-customized`**, never `refresh`, because a refresh would overwrite the carried edits. Any other copy → **`refresh`**.

**`adopt`'s write is identical to `materialize`'s or `refresh`'s: the CURRENT template content, not
the version the file happened to match.**

A caller checks `matchesKnownVersion` against *any* known
version (current plus every recorded prior/superseded body), not only the current one — comparing
only the current version would leave a project that skipped a release still frozen, which is most
of the cases this verdict exists for — but adopting still writes current content in the same pass,
so the freshly-tracked entry never claims a stale version number.

**Report copies (`340`).** For reports, `matchesKnownVersion` checks at most the two most recently superseded bodies per agent (`PRIOR_SEEDS`, `report-defaults.ts`). An older untouched copy is not adopted; if it was edited it reads `stale-customized`, and `/maestro-update`'s reconcile offer (`report-reconcile.ts`) brings it forward on a yes. A copy the reconcile wrote with project edits carries `syncedFrom.baseHash`, so a would-be `refresh` on it reads `stale-customized` instead, and it is offered again rather than overwritten.

Both ordering guarantees (1 outranks everything; 5 precedes 6) are asserted directly in
`test/core/sync-decision.test.ts`, because a reordering would still pass every other test in the
repo.

## `SyncTracking` has three states, not two

| Kind | Means | Produced by |
| --- | --- | --- |
| `{ kind: "tracked", hash }` | A copy of the template as of `hash` | a `reports` entry with `syncedFrom`; any `agent-forks.json` record |
| `{ kind: "detached" }` | The user took ownership | `saveProjectReportOverride` dropping `syncedFrom`; `applyAgentSync(…, "detach")` removing the record |
| `{ kind: "untracked" }` | No record at all | no `reports` entry; no fork record |

`detached` and `untracked` are deliberately distinct. Collapsing them loses the difference between
"this is mine now" and "I have no idea what this file is", and those get different verdicts.

## What each caller supplies

| | `report-sync.ts` | `agent-sync.ts` | `handoff-sync.ts` (`033`) |
| --- | --- | --- | --- |
| The unit | one agent | one forked agent | one `(sender, receiver)` route pair |
| Candidates | tracked ids ∪ `agents_available` | the fork records | tracked ids ∪ the pairs `handoffRoutes()` walks out of the graph, plus `testHintRoutes()`' implementer → later @test pairs (`155`: that payload is written on every success, so it gets a project file too) |
| `localHash` | `sha256` of the whole file | `hashAgentBody` — `name:`/`description:` normalised out | `sha256` of the whole file (a handoff template has no frontmatter to normalise out) |
| `hasTemplate` | a global report default exists | the template still resolves in its recorded tier | a global handoff default exists for the pair |
| `templateAdvanced` | `global.version > syncedFrom.version` (integer, monotonic) | plugin: `template.version !== tracked.pluginVersion` **and** body hashes differ · user: body hashes differ | `global.version > syncedFrom.version` (integer, monotonic) |
| `matchesKnownVersion` (`059`) | file hash ∈ {current global content} ∪ `priorReportSeeds(agent)` | not passed — tracking is always `"tracked"` | file hash ∈ {current global content} ∪ `PRIOR_HANDOFF_SEEDS[id]` |
| On a verdict | writes the file and bumps `syncedFrom` | records it and writes nothing | writes the file and bumps `syncedFrom` |

**`adopt` gets the same write as `materialize`/`refresh` in both callers that pass
`matchesKnownVersion`**, and pushes into a new `adopted` bucket on the summary rather than
`materialized` or `refresh` — those buckets mean something more specific (a genuinely new file, or a
real content change) and conflating them with "we found an orphaned copy and started tracking it
again" would misreport what happened on a purge → reinstall round trip.

**A verdict can still have a side effect in one caller and none in the others.** `034` gave
`handoff-sync.ts` alone a write on `no-template`: it clears a `syncedFrom` left pointing at a global
row somebody deleted on `/templates`, keeps the file, and reports nothing. `decideSync` gained
nothing for it — the branch is in the caller's own verdict switch, which is where "what this verdict
means for me" belongs.

## Adding a fourth caller

Answer the two questions for your thing — *what is the hash over*, and *what does "the template
moved" mean here* — and pass them in. Do **not** add a branch. If you find yourself wanting one, the
new case almost certainly maps onto an existing verdict and the disagreement is about naming.

`handoff-sync.ts` is the evidence that this costs nothing but two answers: it reuses
`report-sync.ts`'s hash rule and version rule verbatim and differs only in *what the candidate set
is* — the routes the workflows wire, rather than a list of agents, because the pair analogue of
`agents_available` would be a cross product. It added **no sixth branch**.

The one thing to decide separately is what a verdict *means for the user*: `report-sync` turns
`materialize`/`refresh` into writes, `agent-sync` turns them into a report and a button. That
mapping belongs in the caller, and it is why `agent-sync`'s `materialized` bucket means "the fork's
own file went missing" rather than "a file was created".
