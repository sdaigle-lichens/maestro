// The tools that write a file, and the input key each names its target with (`364`): the one list and the one
// map every guard and check reads (`approval-guard.ts`, `write-scope.ts`, `handoff-label.ts`,
// `channel-write-guard.ts`, `worktree-write-guard.ts`).
//
// No imports, on purpose: every hook bundle that reaches this module stays as it is (`worktree-write-guard.ts` must
// stay `fs`/`path` only). The hook matchers in `hook-registrations.ts` spell the same names in their own
// order as registered strings, and `session-scope.ts`'s `BOUNDED_TOOLS` adds the read tools: both are other
// lists, not copies of this one.

/** The tools whose purpose is to write a file. Judged by their target path alone (guard-design rule 2). */
export const WRITE_TOOLS = ["Write", "Edit", "MultiEdit", "NotebookEdit"] as const;

/** The input key that names a write tool's target file. A tool not listed here is not a write tool. */
export const WRITE_TOOL_PATH_KEYS: Readonly<Record<string, string>> = {
  Write: "file_path",
  Edit: "file_path",
  MultiEdit: "file_path",
  NotebookEdit: "notebook_path",
};
