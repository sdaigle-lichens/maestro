// `339`: the inputs the pinned, sandbox-exempt image build (`maestro-worker-runtime.cjs --project <main> image`) may use
// from the project: the image keys of `.claude/maestro.json` and the `worker_image.dockerfile` fragment, read from the
// default branch's commit. A sandboxed session can write the working tree, and the pinned build runs outside the
// sandbox, so a value only the working tree holds is never built: when the working tree's value differs from the
// committed one, the build REFUSES and names the key or file (decision recorded in `workers-and-landing`). The
// build then uses the committed bytes, so a change made after this check changes nothing it builds, and the tag
// equals the one a launch computes from the same (unchanged) working tree.
//
// The git runner and the working-tree reader are injected: this module starts no process.

import { checkDockerfileFragment, parseWorkerImage, type DockerfileFragment } from "./worker-runtime.js";
import { teardownConfigRef } from "./worktree-teardown.js";
import type { GitRunner } from "./worktree-footprint.js";

const CONFIG = ".claude/maestro.json";

/** The maestro.json keys that feed the worker image (its tag and its Dockerfile). */
export const IMAGE_CONFIG_KEYS = ["worker_image", "verify_command", "worker_skip_plugins"] as const;

export type CommittedImageInputs =
  | {
      ok: true;
      /** The ref the inputs were read from (`refs/heads/<default branch>`). */
      ref: string;
      workerImage: unknown;
      verifyCommand: string | null;
      workerSkipPlugins: unknown;
      /** The committed fragment, already checked by `checkDockerfileFragment`, or null when none is set. */
      fragment: DockerfileFragment | null;
    }
  | { ok: false; why: string };

/** JSON with object keys sorted, so two equal values compare equal whatever their key order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return value === undefined ? "undefined" : JSON.stringify(value);
}

/** The committed text of `rel` at `ref`, `null` when `rel` is not tracked there, `undefined` when git cannot say. */
function committedText(git: GitRunner, projectDir: string, ref: string, rel: string): string | null | undefined {
  const listed = git(projectDir, ["ls-tree", "--name-only", ref, "--", rel]);
  if (!listed.ok) return undefined;
  if (!listed.out.trim()) return null;
  const shown = git(projectDir, ["cat-file", "blob", `${ref}:./${rel}`]);
  return shown.ok ? shown.out : undefined;
}

const verifyOf = (config: Record<string, unknown>): string | null => {
  const v = config.verify_command;
  return typeof v === "string" && v.trim() ? v.trim() : null;
};

/**
 * The image inputs committed on the default branch, or why the pinned build refuses. `readWorking(rel)` is the
 * working tree's text of a project-relative file, `null` when it is missing or unreadable. Refuses when: no
 * default branch can be named; git cannot read the commit; the committed or working maestro.json is not a JSON
 * object; any `IMAGE_CONFIG_KEYS` value differs between the two (an untracked maestro.json counts as one with none
 * of them); the committed `worker_image` is invalid; the fragment it names is not committed, differs from the
 * working tree's file, or is refused by `checkDockerfileFragment`. The git runner's output is trimmed, so file
 * texts are compared trimmed at their ends; the fragment returned is the working tree's text as read for that
 * comparison, never read again.
 */
export function committedImageInputs(
  git: GitRunner,
  projectDir: string,
  readWorking: (rel: string) => string | null
): CommittedImageInputs {
  const refuse = (why: string): CommittedImageInputs => ({ ok: false, why });
  const ref = teardownConfigRef(git, projectDir);
  if (!ref)
    return refuse("no default branch could be named (origin/HEAD is unset and the main checkout is on a task branch)");
  const branch = ref.replace(/^refs\/heads\//, "");
  const parse = (text: string | null, where: string): Record<string, unknown> | string => {
    if (text === null) return {};
    try {
      const v: unknown = JSON.parse(text);
      return v && typeof v === "object" && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : `${where} is not a JSON object`;
    } catch {
      return `${where} is not valid JSON`;
    }
  };
  const committedConfig = committedText(git, projectDir, ref, CONFIG);
  if (committedConfig === undefined) return refuse(`git could not read ${CONFIG} on ${branch}`);
  const committed = parse(committedConfig, `${CONFIG} on ${branch}`);
  if (typeof committed === "string") return refuse(committed);
  const working = parse(readWorking(CONFIG), `the working tree's ${CONFIG}`);
  if (typeof working === "string") return refuse(working);
  const changed = IMAGE_CONFIG_KEYS.filter((k) =>
    k === "verify_command"
      ? verifyOf(committed) !== verifyOf(working)
      : canonical(committed[k]) !== canonical(working[k])
  );
  if (changed.length)
    return refuse(
      `${changed.map((k) => `\`${k}\``).join(", ")} in ${CONFIG} ${changed.length === 1 ? "differs" : "differ"} from ${branch}'s commit${
        committedConfig === null ? ` (${CONFIG} is not committed there)` : ""
      }; commit the change on ${branch} or undo it first`
    );
  const image = parseWorkerImage(committed.worker_image);
  if (!image.ok) return refuse(image.message);
  let fragment: DockerfileFragment | null = null;
  const rel = image.setting.dockerfile;
  if (rel) {
    const text = committedText(git, projectDir, ref, rel);
    if (text === undefined) return refuse(`git could not read ${rel} on ${branch}`);
    if (text === null)
      return refuse(`worker_image.dockerfile names ${rel}, which is not committed on ${branch}; commit it first`);
    const own = readWorking(rel);
    if (own === null || own.trim() !== text.trim())
      return refuse(
        `${rel} (worker_image.dockerfile) differs from ${branch}'s commit; commit the change on ${branch} or undo it first`
      );
    // The working tree's text as read once here (equal to the commit's but for the whitespace git's output loses at
    // its ends), so the tag matches the one a launch computes from the same file; a change after this read is unused.
    const checked = checkDockerfileFragment(own, rel);
    if (!checked.ok) return refuse(checked.message);
    fragment = { path: rel, text: own };
  }
  return {
    ok: true,
    ref,
    workerImage: committed.worker_image,
    verifyCommand: verifyOf(committed),
    workerSkipPlugins: committed.worker_skip_plugins,
    fragment,
  };
}
