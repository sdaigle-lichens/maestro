// `407`: the one set of shell names. The pinned-run git planner (protected-plugin.ts), the approval guard, the
// session heartbeat and the hook proof (through the heartbeat's `isShellName`) all read it, so a shell one of them
// knows is a shell to all. It is the union of the lists each of them kept before: a name is only ever added.
//
// `busybox` is not in the set: it is a shell only through its applet (`busybox sh -c ...`). The planner reads the
// applet as the program it runs; the heartbeat and the hook proof count a `busybox` process as a shell
// (`BUSYBOX`). Imports nothing, so every bundle can carry it.

/** The POSIX-style and other shells whose script (`-c` text, file or input) runs commands. */
export const SHELL_NAMES: readonly string[] = [
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "mksh",
  "lksh",
  "oksh",
  "pdksh",
  "ash",
  "yash",
  "posh",
  "fish",
];

/** The multi-call binary whose applets include shells (`busybox sh`, `busybox ash`, `busybox hush`). */
export const BUSYBOX = "busybox";

/** The alternation of `SHELL_NAMES`, for a pattern that mixes shells with other programs. */
export const SHELL_NAMES_ALTERNATION = SHELL_NAMES.join("|");

const SHELL_SET = new Set(SHELL_NAMES);

/** Is `name` (a program's base name, exactly) a shell in the shared set? `busybox` is not. */
export function isShellProgram(name: string): boolean {
  return SHELL_SET.has(name);
}
