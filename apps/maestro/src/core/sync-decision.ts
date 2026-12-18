// The one rule for "a project copy that tracks a moving global template".
//
// LIFTED OUT OF report-sync.ts, which is where it was written down first and where the four cases
// are stated in prose at the top of the file. `031` needed exactly the same decision for a FORKED
// AGENT — a project-local copy of a `user`/plugin agent that records where it came from — and a
// second implementation of these five branches is the failure that ticket exists to avoid, the
// same way `resolveReport` is shared between the hook and the app so the two "must never be able
// to disagree".
//
// It is `fs`-free and knows nothing about reports or agents. The two things that DO differ between
// the callers are handed in already answered:
//
//   - the HASH. Reports hash the whole file; a forked agent hashes its body with the `name:` and
//     `description:` frontmatter lines normalised out (`hashAgentBody`), because those two are
//     expected to diverge — the description is the user's own, and a renamed fork rewrote its own
//     name. A whole-file hash would mark every fork as user-modified the moment either changed,
//     and the refresh branch below would then never fire for anybody.
//   - "has the template MOVED?". A report compares the global store's integer `version`. A
//     plugin-tier fork asks for the plugin's `version` STRING to differ AND its body hash to
//     differ. The version half is necessary because a plugin's files come from a per-VERSION
//     marketplace cache that `autoUpdate` only re-pulls when that string changes (see the
//     `updating-maestro` skill) — a plugin edit shipped without a bump genuinely IS "no update
//     available", and reporting it otherwise would promise a refresh no delivery path can
//     deliver. The body half is what keeps a bump that never touched THIS agent from being
//     reported as one that did. A `user`-tier fork has no version at all (`~/.claude/agents/*.md`
//     are hand-edited files), so it compares template content hashes alone.
//
// Nothing here writes. The caller decides whether a verdict becomes a file write (install's report
// sync does) or stays a read-only report (agent sync does — see agent-sync.ts).

/**
 * What the project copy claims about its own provenance.
 *
 * - `tracked` — it is a copy of the template as of `hash`, and may be refreshed.
 * - `detached` — the user took ownership: a hand-authored report override (a `reports` entry with
 *   no `syncedFrom`), or a forked agent whose provenance record was dropped by "detach". Never
 *   compared against the template, never touched, never reported.
 * - `untracked` — there is no record at all. Distinct from `detached`: a file sitting where a copy
 *   would go, with nothing pointing at it, is somebody else's and is left alone.
 */
export type SyncTracking =
  | {
      kind: "tracked";
      hash: string;
      /**
       * `340`: the copy is the template merged with the project's own edits (a reconcile wrote it), not the
       * template verbatim. While it still matches `hash` it reads `unchanged`; once the template moves again it
       * reads `stale-customized`, never `refresh`, because a refresh would overwrite the carried edits.
       */
      carriesEdits?: boolean;
    }
  | { kind: "detached" }
  | { kind: "untracked" };

export type SyncVerdict =
  /** Owned by the user — out of scope entirely. */
  | "detached"
  /** Nothing to sync from: no global default, or the template no longer resolves anywhere. */
  | "no-template"
  /** No project copy on disk. The template's content is what belongs there. */
  | "materialize"
  /** Untouched since the last sync, and the template has moved on. Safe to overwrite. */
  | "refresh"
  /**
   * No tracking entry, but the on-disk bytes match a version of the template the caller knows
   * about (`059`). Evidence the install itself wrote this file and nobody has touched it since —
   * e.g. a `--purge` deleted the config that tracked it but left the file. Treated like
   * `materialize`/`refresh`: the caller writes the CURRENT template content and records fresh
   * tracking, which is what stops the file being reported as this verdict again next time.
   */
  | "adopt"
  /** The user edited it. Left alone on disk, surfaced so they know why it is not being updated. */
  | "stale-customized"
  /** Nothing to do. */
  | "unchanged";

export interface SyncDecisionInput {
  tracking: SyncTracking;
  /** The project copy's current hash, in whatever normalisation the caller uses. Null ⇒ no file. */
  localHash: string | null;
  /** There is a template to sync from at all. */
  hasTemplate: boolean;
  /** Has the template moved past what `tracking` recorded? Only consulted for a `tracked` copy. */
  templateAdvanced: boolean;
  /**
   * Only consulted when `tracking.kind === "untracked"`: does the on-disk content's hash match
   * SOME version of the template the caller knows about — not only the current one?
   *
   * That "any known version, not just current" scope is the whole point and is deliberate: a file
   * matching the CURRENT template proves it beyond doubt (writing the current content over it
   * would produce the same bytes), but restricting the check to that case alone would leave
   * exactly the projects a purge-then-reinstall is meant to fix still frozen — one purged before
   * the global default's most recent bump holds an OLDER version's bytes verbatim, and "current
   * only" calls that genuinely unattributable forever. A match against any recorded prior version
   * is the same evidence, one version late; the caller's write on `adopt` brings the file to the
   * CURRENT version in the same pass, so it never sits tracking a version that no longer exists.
   *
   * Optional and defaults to `false` — a caller with no notion of "known past content" (today,
   * `agent-sync.ts`'s forked-agent check, whose tracking is never `untracked`) is unaffected: an
   * untracked file still reads as `unchanged`, exactly as it did before this field existed.
   */
  matchesKnownVersion?: boolean;
}

/**
 * The six branches, in the order report-sync.ts has always applied them — cheapest and most
 * fundamental first, so that "the user owns this" outranks every other consideration and "there is
 * nothing to sync from" is answered before anything is compared.
 */
export function decideSync({
  tracking,
  localHash,
  hasTemplate,
  templateAdvanced,
  matchesKnownVersion,
}: SyncDecisionInput): SyncVerdict {
  if (tracking.kind === "detached") return "detached";
  if (!hasTemplate) return "no-template";
  if (localHash === null) return "materialize";
  // A file already sits where the copy would go, but nothing tracks it. Treating it as
  // unmodified-since a sync that never happened would overwrite an unrelated file, so it is left
  // alone UNLESS its content is itself the evidence — see `matchesKnownVersion` above.
  if (tracking.kind === "untracked") return matchesKnownVersion ? "adopt" : "unchanged";
  if (localHash !== tracking.hash) return "stale-customized";
  if (!templateAdvanced) return "unchanged";
  return tracking.carriesEdits ? "stale-customized" : "refresh";
}

// `331`: the steps the two STORE-backed callers (report-sync.ts, handoff-sync.ts) shared line for line. Both keep a
// `{ id, syncedFrom? }` entry in maestro.json per copy and sync it from a global store row `{ content, version }`.
// Still `fs`-free: the hash and the write are handed in.

/** What a store-backed copy records about the template it was last synced from. */
export interface StoreSyncRecord {
  version: number;
  hash: string;
  /**
   * `340`: set only by a reconcile whose merged text is not the template verbatim — the hash of the template
   * content the merge was rebased onto. Its presence marks the copy as carrying project edits (`carriesEdits`).
   */
  baseHash?: string;
}

/** A global store row: the template's current content and its integer version. */
export interface StoreTemplate {
  content: string;
  version: number;
}

/**
 * The tracking of a store-backed copy from its maestro.json entry: an entry with `syncedFrom` is tracked, an entry
 * without one is a hand-authored override (`detached`, the shape `saveProject*Override` writes), and no entry at
 * all is `untracked` (a file with nothing pointing at it).
 */
export function trackingOf(
  entry: { syncedFrom?: { hash: string; baseHash?: string } } | undefined | null
): SyncTracking {
  if (!entry) return { kind: "untracked" };
  if (!entry.syncedFrom) return { kind: "detached" };
  // `340`: the key is added only for a reconciled copy, so a plain tracked copy keeps its old shape.
  return entry.syncedFrom.baseHash
    ? { kind: "tracked", hash: entry.syncedFrom.hash, carriesEdits: true }
    : { kind: "tracked", hash: entry.syncedFrom.hash };
}

/**
 * The hashes of every known version of a template: its CURRENT content plus every body it was ever seeded with
 * (`priorBodies`). None when there is no template. Feeds `matchesKnownVersion`.
 */
export function knownTemplateHashes(
  template: StoreTemplate | null,
  priorBodies: readonly string[],
  hash: (text: string) => string
): string[] {
  return template ? [template.content, ...priorBodies].map(hash) : [];
}

/** The summary bucket each writing verdict lands in. */
export type WrittenBucket = "materialized" | "refreshed" | "adopted";

/**
 * The write-and-record step: on `materialize`, `refresh` or `adopt`, writes the template's CURRENT content (an
 * `adopt` that already matches is rewritten anyway, so tracking always ends up recorded without a second "did it
 * already match" check) and returns the record to store and the summary bucket. Null, and nothing written, for any
 * other verdict.
 */
export function writeAndRecord(
  verdict: SyncVerdict,
  template: StoreTemplate,
  write: (content: string) => void,
  hash: (text: string) => string
): { bucket: WrittenBucket; syncedFrom: StoreSyncRecord } | null {
  const bucket: WrittenBucket | null =
    verdict === "materialize"
      ? "materialized"
      : verdict === "refresh"
        ? "refreshed"
        : verdict === "adopt"
          ? "adopted"
          : null;
  if (bucket === null) return null;
  write(template.content);
  return { bucket, syncedFrom: { version: template.version, hash: hash(template.content) } };
}
