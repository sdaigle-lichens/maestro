// Manager approval (`177`): with the opt-in `manager_approval` setting on, an epic's manager is the
// approving authority for a CONTAINERIZED worker's human-review, commit and merge stops, and only a
// fixed list of situations escalates to the user.
//
// An approval is a record file in a directory OUTSIDE the repository (default
// `~/.config/maestro/approvals/`), keyed by project, epic, task and stop. The worker launcher mounts
// that directory read-only into every worker container, so a worker reads approvals and never
// writes one. The worker's gate accepts a stop only when a record matches its exact task, stop and
// commit; pane text and messages (task 176's `[manager message]`) never count.
//
// Two writers, and only two: the epic CLI (`maestro-epic.cjs approve`, the manager's own judgment,
// `source: "manager"`, refused for anything on the escalation list) and the manager session's
// AskUserQuestion hook (the user's answer to an escalation, `source: "user"`). The CLI has no way to
// write a `user` record.
//
// `194`: with the opt-in `approvals_in_manager` setting on, any worker's stops (host or container) are
// asked to the USER in the manager session. Every `user` record is signed (Ed25519) by the recording
// hook; the private key stays under `~/.config/maestro/keys/`, which is never mounted into a
// container, and the public key sits beside the records. An unsigned or altered `user` record counts
// for nothing. On the host this is permission-level protection (deny rules, the approval guard hook),
// not the isolation a container gives.
//
// `fs`/`path`/`crypto` only, so the bundle runs under bare node and carries no `node:sqlite`.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { MaestroConfigV3 } from "./types.js";
import { readJsonSafe } from "./config.js";
import { classifyHostRun } from "./merge-trust.js";
import { taskStem, writeAtomic } from "./runtime-helpers.js";
import { excludedCommandHint } from "./protected-plugin.js";
import { mainCheckoutRoot, worktreeBranchFor, worktreePathFor } from "./worktree.js";
import {
  commitSlot,
  isContainerView,
  newestRecordFile,
  writeRecordFile,
  writeRecordTombstone,
} from "./approval-record-files.js";

export const APPROVAL_STOPS = ["human review", "commit", "merge"] as const;
export type ApprovalStop = (typeof APPROVAL_STOPS)[number];

/** Overrides the approvals directory (tests, and the container, where the host path is mounted elsewhere). */
export const APPROVALS_DIR_ENV = "MAESTRO_APPROVALS_DIR";
/** Relative to the host user's home. */
export const APPROVALS_REL = path.join(".config", "maestro", "approvals");

/**
 * The one reader of `manager_approval`: true only for the boolean `true`. Absent, `false` or any
 * other value (including the string "true") is off, so nothing changes by default.
 */
export function resolveManagerApproval(cfg: MaestroConfigV3 | null | undefined): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.manager_approval;
  return v === true;
}

/** Manager approval applies to a containerized worker only: a host worker can forge a record. */
export function managerApprovalApplies(cfg: MaestroConfigV3 | null | undefined, containerWorker: boolean): boolean {
  return containerWorker && resolveManagerApproval(cfg);
}

/**
 * `194`: the one reader of `approvals_in_manager`, true only for the boolean `true`. It applies to
 * host and containerized workers alike.
 */
export function resolveApprovalsInManager(cfg: MaestroConfigV3 | null | undefined): boolean {
  if (!cfg || cfg.version !== 3) return false;
  const v: unknown = cfg.approvals_in_manager;
  return v === true;
}

/**
 * `194`: where a worker's human-review, commit or merge stop is settled.
 * `manager-judges`: `manager_approval` covers it (a containerized worker; `177`'s rules unchanged).
 * `ask-manager`: the user answers it in the manager session. `ask-here`: the worker asks in its own.
 */
export type ApprovalRoute = "ask-here" | "ask-manager" | "manager-judges";

export function approvalRoute(input: {
  containerWorker: boolean;
  /** The worker's `manager_approval` (recorded at launch, else live). */
  managerApproval: boolean;
  /** The worker's `approvals_in_manager` (recorded at launch, else live). */
  approvalsInManager: boolean;
  /** The task's epic manager session name, or null when there is none. */
  manager: string | null | undefined;
  /** A send to that manager failed and was recorded (`approval-request --unreachable`). */
  unreachable?: boolean;
  /**
   * Whether the manager's session is open. `false` makes the worker ask in its own session. Null or
   * absent means it cannot be told (a containerized worker): the recorded manager counts as live.
   */
  managerLive?: boolean | null;
  /**
   * `219`: the manager escalated this worker's stop to the user and the user's answer could not be
   * recorded, so the user answers in the worker's own pane (`approval-request --unreachable`, accepted
   * under `manager_approval` only while that escalation is pending). It ends `manager-judges`.
   */
  userFallback?: boolean;
}): ApprovalRoute {
  if (input.containerWorker && input.managerApproval && !input.userFallback) return "manager-judges";
  const reachable = !!input.manager?.trim() && !input.unreachable && input.managerLive !== false;
  return input.approvalsInManager && reachable ? "ask-manager" : "ask-here";
}

/** Where approvals live: the env override, else `<home>/.config/maestro/approvals`. */
export function approvalsDir(home: string, env: Record<string, string | undefined> = process.env): string {
  const override = env[APPROVALS_DIR_ENV]?.trim();
  return override ? override : path.join(home, APPROVALS_REL);
}

/** `Human Review`, `human-review` and `human_review` all name the stop `human review`. */
export function normalizeStop(stop: unknown): ApprovalStop | null {
  if (typeof stop !== "string") return null;
  const s = stop
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, " ");
  return (APPROVAL_STOPS as readonly string[]).includes(s) ? (s as ApprovalStop) : null;
}

function stopSlug(stop: ApprovalStop): string {
  return stop.replace(/ /g, "-");
}

/** A path-safe key for a project: its slug plus a short hash of the main checkout's real path. */
export function projectKeyFor(projectRoot: string): string {
  const root = path.resolve(mainCheckoutRoot(path.resolve(projectRoot)));
  const slug =
    path
      .basename(root)
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "-")
      .replace(/^[-.]+/, "") || "project";
  return `${slug}-${crypto.createHash("sha256").update(root).digest("hex").slice(0, 10)}`;
}

export interface ApprovalKey {
  project: string;
  epic: string;
  task: string;
  stop: ApprovalStop;
}

function keyDir(root: string, key: ApprovalKey): string {
  return path.join(root, key.project, key.epic, taskStem(key.task));
}

export function approvalFile(root: string, key: ApprovalKey): string {
  return path.join(keyDir(root, key), `${stopSlug(key.stop)}.json`);
}

function escalationFile(root: string, key: ApprovalKey): string {
  return path.join(keyDir(root, key), `${stopSlug(key.stop)}.escalation.json`);
}

/** `386`: the stop's numbered approval records, `<keyDir>/<stop>/<seq>-<commit>.json` (approval-record-files.ts). */
export function approvalRecordsFolder(root: string, key: ApprovalKey): string {
  return path.join(keyDir(root, key), stopSlug(key.stop));
}

/** `386`: the stop's numbered pending escalations, `<keyDir>/<stop>.escalation/<seq>-<commit>.json`. */
export function escalationRecordsFolder(root: string, key: ApprovalKey): string {
  return path.join(keyDir(root, key), `${stopSlug(key.stop)}.escalation`);
}

// ------------------------------------------------------------------------------------ records

export type ApprovalDecision = "approved" | "rejected";
export type ApprovalSource = "manager" | "user";

export interface ApprovalRecord {
  version: 1;
  project: string;
  epic: string;
  task: string;
  stop: ApprovalStop;
  commit: string;
  decision: ApprovalDecision;
  note?: string;
  /** `manager`: the manager's own judgment. `user`: the user's answer in the manager session. */
  source: ApprovalSource;
  /** Set on a `user` record: the escalation reason it answers. */
  escalation?: EscalationReason;
  /** Set on a `user` record: the answer text as the hook saw it. */
  answer?: string;
  ts: string;
  /** `194`: set on a `user` record: the recording hook's Ed25519 signature, base64. */
  signature?: string;
  /**
   * `298`: what the manager approved on: `green` (the full verification) or `affected-green` (affected
   * tests green, the full verification left to the landing). Outside the signature: only a manager's own,
   * unsigned record carries it.
   */
  suite?: ApprovableSuite;
}

export interface PendingEscalation {
  version: 1;
  project: string;
  epic: string;
  task: string;
  stop: ApprovalStop;
  commit: string;
  reason: EscalationReason;
  ts: string;
}

function jsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * `386`: one record write: the legacy file an older container reads, then the next numbered file every newer
 * reader trusts. Both hold the same text.
 */
function writeBoth(legacy: string, folder: string, value: { commit: string }): void {
  const text = jsonText(value);
  writeAtomic(legacy, text);
  writeRecordFile(folder, text, value.commit);
}

/**
 * `386`: what the numbered files say for one stop. `ok` carries the newest record's parsed value and text; `none`
 * is no record (none written, or a tombstone); `bad` is a newest file that is not a valid record; `older-host` is
 * a container that finds only the legacy file, which an older host plugin wrote (its content can be stale there).
 * On the host, a stop with no numbered file at all is read from the legacy file (records written before `386`).
 */
export type RecordRead =
  | { state: "ok"; value: Record<string, unknown>; text: string; numbered: boolean }
  | { state: "none"; numbered: boolean }
  | { state: "bad"; reason: string }
  | { state: "older-host" };

function readRecord(folder: string, legacy: string, container: boolean): RecordRead {
  const newest = newestRecordFile(folder);
  if (newest.kind === "bad") return { state: "bad", reason: newest.why };
  if (newest.kind === "tombstone") return { state: "none", numbered: true };
  if (newest.kind === "record") {
    let value: unknown;
    try {
      value = JSON.parse(newest.text);
    } catch {
      return { state: "bad", reason: "the newest record file is not JSON" };
    }
    if (!value || typeof value !== "object" || Array.isArray(value))
      return { state: "bad", reason: "the newest record file is not a record" };
    const v = value as Record<string, unknown>;
    if (commitSlot(v.commit) !== newest.slot)
      return { state: "bad", reason: "the newest record file's name and its commit disagree" };
    return { state: "ok", value: v, text: newest.text, numbered: true };
  }
  if (!fs.existsSync(legacy)) return { state: "none", numbered: false };
  if (container) return { state: "older-host" };
  const raw = readJsonSafe(legacy);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { state: "bad", reason: "the record is malformed" };
  return { state: "ok", value: raw as Record<string, unknown>, text: "", numbered: false };
}

/** `386`: the stop's approval record as the numbered files say (see `RecordRead`). */
export function readApprovalState(root: string, key: ApprovalKey, container = isContainerView()): RecordRead {
  return readRecord(approvalRecordsFolder(root, key), approvalFile(root, key), container);
}

/** `386`: the stop's pending escalation as the numbered files say (see `RecordRead`). */
export function readPendingEscalationState(root: string, key: ApprovalKey, container = isContainerView()): RecordRead {
  return readRecord(escalationRecordsFolder(root, key), escalationFile(root, key), container);
}

/** `386`: the words for a container whose host is on a plugin older than the numbered records. */
export const OLDER_HOST_REASON =
  "the host wrote this stop's record with a Maestro plugin older than 386 (no numbered record file), and this container cannot trust that file's content";

// ------------------------------------------------------------------------------- signing

/** Relative to the host user's home. Never mounted into a worker container. */
export const KEYS_REL = path.join(".config", "maestro", "keys");
export const SIGNING_KEY_FILE = "approval-signing.key";
export const PUBLIC_KEY_FILE = "approval-key.pub";

export function keysDir(home: string): string {
  return path.join(home, KEYS_REL);
}

/** What a signature covers. A change to any of these fields breaks it. */
function signingPayload(r: ApprovalRecord): Buffer {
  return Buffer.from(
    JSON.stringify([
      "maestro-approval-v1",
      r.project,
      r.epic,
      path.basename(r.task),
      r.stop,
      r.commit,
      r.decision,
      r.note ?? "",
      r.ts,
    ])
  );
}

/**
 * The private key in `keys`, created on first use, with its public half (re)written beside the
 * records in `root` so a worker, containerized or not, can verify.
 */
export function ensureSigningKey(keys: string, root: string): crypto.KeyObject {
  const file = path.join(keys, SIGNING_KEY_FILE);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(keys, { recursive: true, mode: 0o700 });
    const pem = crypto.generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" });
    try {
      fs.writeFileSync(file, pem, { flag: "wx", mode: 0o600 });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
  const key = crypto.createPrivateKey(fs.readFileSync(file, "utf8"));
  const pub = crypto.createPublicKey(key).export({ type: "spki", format: "pem" }).toString();
  const target = path.join(root, PUBLIC_KEY_FILE);
  writeAtomic(target, pub);
  return key;
}

/** Is `record` signed by the key whose public half is in `root`? Anything unreadable is "no". */
export function verifyApprovalSignature(root: string, record: ApprovalRecord): boolean {
  try {
    if (typeof record.signature !== "string" || !record.signature) return false;
    const pub = crypto.createPublicKey(fs.readFileSync(path.join(root, PUBLIC_KEY_FILE), "utf8"));
    return crypto.verify(null, signingPayload(record), pub, Buffer.from(record.signature, "base64"));
  } catch {
    return false;
  }
}

export interface RecordInput extends ApprovalKey {
  commit: string;
  decision: ApprovalDecision;
  note?: string;
  source: ApprovalSource;
  escalation?: EscalationReason;
  answer?: string;
  /** `194`: the recording hook's private key; without it a `user` record never verifies. */
  signWith?: crypto.KeyObject;
  suite?: ApprovableSuite;
}

/** Write a record (replacing the stop's previous one) and clear any pending escalation it answers. */
export function writeApproval(root: string, input: RecordInput): { file: string; record: ApprovalRecord } {
  const record: ApprovalRecord = {
    version: 1,
    project: input.project,
    epic: input.epic,
    task: path.basename(input.task),
    stop: input.stop,
    commit: input.commit.trim(),
    decision: input.decision,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    source: input.source,
    ...(input.escalation ? { escalation: input.escalation } : {}),
    ...(input.answer ? { answer: input.answer } : {}),
    ...(input.suite ? { suite: input.suite } : {}),
    ts: new Date().toISOString(),
  };
  if (input.signWith) record.signature = crypto.sign(null, signingPayload(record), input.signWith).toString("base64");
  const file = approvalFile(root, input);
  writeBoth(file, approvalRecordsFolder(root, input), record);
  if (input.source === "user") {
    writeUserAnswer(root, input, record);
    clearPendingEscalation(root, input);
  }
  return { file, record };
}

/** `386`: removes the stop's pending escalation: the legacy file, and a tombstone among the numbered ones. */
function clearPendingEscalation(root: string, key: ApprovalKey): void {
  fs.rmSync(escalationFile(root, key), { force: true });
  writeRecordTombstone(escalationRecordsFolder(root, key));
}

/** The stop's newest record (`386`: the newest numbered file only), or null for none or a bad one. */
export function readApproval(root: string, key: ApprovalKey): ApprovalRecord | null {
  const read = readApprovalState(root, key);
  return read.state === "ok" ? (read.value as unknown as ApprovalRecord) : null;
}

export function writePendingEscalation(
  root: string,
  key: ApprovalKey,
  commit: string,
  reason: EscalationReason
): { file: string } {
  const pending: PendingEscalation = {
    version: 1,
    project: key.project,
    epic: key.epic,
    task: path.basename(key.task),
    stop: key.stop,
    commit: commit.trim(),
    reason,
    ts: new Date().toISOString(),
  };
  const file = escalationFile(root, key);
  writeBoth(file, escalationRecordsFolder(root, key), pending);
  return { file };
}

/** The stop's pending escalation (`386`: the newest numbered file only), or null for none or a bad one. */
export function readPendingEscalation(root: string, key: ApprovalKey): PendingEscalation | null {
  const read = readPendingEscalationState(root, key);
  return read.state === "ok" ? (read.value as unknown as PendingEscalation) : null;
}

// ------------------------------------------------------------------------------------ matching

export type ApprovalCheck =
  | { ok: true; record: ApprovalRecord }
  | {
      ok: false;
      code:
        | "missing"
        | "wrong-task"
        | "wrong-stop"
        | "wrong-commit"
        | "no-commit"
        | "rejected"
        | "malformed"
        | "unsigned"
        // `386`: a container whose host wrote only the legacy file (a plugin older than the numbered records).
        | "older-host";
      reason: string;
    };

/** Two commits match when both are at least 7 hex characters and one is a prefix of the other. */
export function sameCommit(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (x.length < 7 || y.length < 7 || !/^[0-9a-f]+$/.test(x) || !/^[0-9a-f]+$/.test(y)) return false;
  return x.startsWith(y) || y.startsWith(x);
}

/**
 * The gate's decision: does `record` approve THIS task, stop and commit? A record for another task,
 * stop or commit is refused with the reason named; so is a rejection and a record with no commit.
 */
export function checkApproval(
  record: ApprovalRecord | null | undefined,
  want: { task: string; stop: ApprovalStop; commit: string | null | undefined; noCommitBecause?: string }
): ApprovalCheck {
  if (!record) return { ok: false, code: "missing", reason: "no approval record exists for this stop yet" };
  if (record.version !== 1 || typeof record.task !== "string" || typeof record.commit !== "string")
    return { ok: false, code: "malformed", reason: "the approval record is malformed" };
  if (path.basename(record.task) !== path.basename(want.task))
    return {
      ok: false,
      code: "wrong-task",
      reason: `the record is for task ${record.task}, not ${path.basename(want.task)}`,
    };
  if (record.stop !== want.stop)
    return { ok: false, code: "wrong-stop", reason: `the record is for the "${record.stop}" stop, not "${want.stop}"` };
  // With nothing to compare against, the record is neither a match nor a mismatch: say why.
  if (!want.commit)
    return {
      ok: false,
      code: "no-commit",
      reason:
        `the commit this stop is about cannot be resolved${want.noCommitBecause ? ` (${want.noCommitBecause})` : ""}, ` +
        `so the record for commit ${record.commit} cannot be compared with it`,
    };
  if (!sameCommit(record.commit, want.commit))
    return {
      ok: false,
      code: "wrong-commit",
      reason: `the record approves commit ${record.commit}, not ${want.commit}`,
    };
  if (record.decision !== "approved")
    return {
      ok: false,
      code: "rejected",
      reason: `the ${record.source === "user" ? "user" : "manager"} rejected this stop${record.note ? `: ${record.note}` : ""}`,
    };
  return { ok: true, record };
}

/**
 * Read the record at the key's path and judge it for `commit`. `194`: a `user` record counts only
 * with a valid signature for this project and epic. `userOnly` (every route but `manager-judges`)
 * also refuses a record the user did not answer.
 */
export function findApproval(
  root: string,
  key: ApprovalKey,
  commit: string | null | undefined,
  options: { userOnly?: boolean; noCommitBecause?: string } = {}
): ApprovalCheck {
  const read = readApprovalState(root, key);
  if (read.state === "older-host") return { ok: false, code: "older-host", reason: OLDER_HOST_REASON };
  if (read.state === "bad")
    return { ok: false, code: "malformed", reason: `the approval record is malformed: ${read.reason}` };
  const judged = judgeRecord(
    root,
    key,
    read.state === "ok" ? (read.value as unknown as ApprovalRecord) : null,
    commit,
    options
  );
  // `386`: on the host (fresh view) the legacy file an older container reads must not say less than the
  // numbered one: when its text differs, it is judged too, and a refusal from either refuses. Never the other way
  // round: a legacy file never approves what the newest numbered file does not.
  if (!judged.ok || read.state !== "ok" || !read.numbered || isContainerView()) return judged;
  const legacy = approvalFile(root, key);
  let legacyText: string | null = null;
  try {
    legacyText = fs.readFileSync(legacy, "utf8");
  } catch {
    legacyText = null;
  }
  if (legacyText === read.text) return judged;
  const raw = legacyText === null ? null : readJsonSafe(legacy);
  const legacyCheck = judgeRecord(
    root,
    key,
    raw && typeof raw === "object" ? (raw as ApprovalRecord) : null,
    commit,
    options
  );
  return legacyCheck.ok ? judged : legacyCheck;
}

/** One record judged for `commit`: the user-only rule, the signature, then `checkApproval`. */
function judgeRecord(
  root: string,
  key: ApprovalKey,
  record: ApprovalRecord | null,
  commit: string | null | undefined,
  options: { userOnly?: boolean; noCommitBecause?: string }
): ApprovalCheck {
  if (record && options.userOnly && record.source !== "user")
    return {
      ok: false,
      code: "missing",
      reason: "only the user's own recorded answer settles this stop, and there is none",
    };
  if (
    record?.source === "user" &&
    (record.project !== key.project || record.epic !== key.epic || !verifyApprovalSignature(root, record))
  )
    return {
      ok: false,
      code: "unsigned",
      reason: "the recorded user answer is not signed by this machine's recording hook, or was changed after signing",
    };
  const { noCommitBecause } = options;
  return checkApproval(record, { task: key.task, stop: key.stop, commit, noCommitBecause });
}

/** Runs git in `cwd` and returns its trimmed output, or null on failure. Supplied by the caller. */
export type GitRead = (cwd: string, args: string[]) => string | null;

/**
 * The commit a stop on `task` is about when none is named: the task worktree's HEAD, else (host) the
 * task branch's tip, else the checkout's HEAD. A `merge` stop is about the task branch's tip even in
 * a worktree, whose HEAD can be detached from it. `189`: a containerized worker never takes the main
 * checkout's, whose view can be stale.
 */
export function stopCommitFor(
  projectDir: string,
  task: string,
  containerWorker: boolean,
  git: GitRead,
  stop?: ApprovalStop | null
): string | null {
  const main = mainCheckoutRoot(projectDir);
  const worktree = worktreePathFor(main, path.basename(task));
  const branch = worktreeBranchFor(task);
  const tipIn = (cwd: string) =>
    branch ? git(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]) : null;
  if (worktree && fs.existsSync(worktree))
    return (stop === "merge" ? tipIn(worktree) : null) || git(worktree, ["rev-parse", "HEAD"]) || null;
  if (containerWorker) return null;
  return tipIn(main) || git(projectDir, ["rev-parse", "HEAD"]) || null;
}

/** Why `stopCommitFor` found no commit, in words for the worker. */
export function noStopCommitReason(projectDir: string, task: string, containerWorker: boolean): string {
  const worktree = worktreePathFor(mainCheckoutRoot(projectDir), path.basename(task));
  if (worktree && fs.existsSync(worktree)) return `git could not read a commit in the task worktree ${worktree}`;
  if (containerWorker)
    return `there is no task worktree${worktree ? ` at ${worktree}` : ""}, and a containerized worker never takes the main checkout's commit`;
  return `git could not read a commit in ${projectDir}`;
}

// ------------------------------------------------------------------------------- escalation

export const ESCALATION_REASONS = [
  "suite-not-green",
  "scope-change",
  "decision-conflict",
  "outward-git",
  "config-change",
  "host-run-change",
  "security-finding",
  "second-redirect",
  "user-approval",
] as const;
export type EscalationReason = (typeof ESCALATION_REASONS)[number];

export function isEscalationReason(v: unknown): v is EscalationReason {
  return typeof v === "string" && (ESCALATION_REASONS as readonly string[]).includes(v);
}

/** What each reason asks the user, in the manager's words. */
export const ESCALATION_TEXT: Record<EscalationReason, string> = {
  "suite-not-green": "the tests this stop needs are red, only partly run or not reported green",
  "scope-change": "the work changes the ticket's scope",
  "decision-conflict": "the work conflicts with an epic decision",
  "outward-git": "a push, or another outward-facing or destructive git operation",
  "config-change": "a change to agents, skills, workflows, rules or settings",
  "host-run-change":
    "the branch changes files that run in host sessions (settings, scripts, hooks, skills, agents, rules, CLAUDE.md, a git hooks folder or plugin source)",
  "security-finding": "a security finding",
  "second-redirect": "a second redirect on the same ticket",
  "user-approval": "this project asks you for a worker's approvals in the manager session",
};

/**
 * Git and hosting commands that leave the machine or destroy history: push (any form), force
 * flags, branch deletion, history rewrites, and the `gh`/`glab` clients.
 */
export type GitOperationKind = "push" | "force-push" | "branch-delete" | "history-rewrite" | "hosting";

export function classifyGitOperation(text: string): GitOperationKind | null {
  const t = text.trim().replace(/\s+/g, " ");
  if (/\bgit\b[^;&|]*\bpush\b/.test(t)) {
    return /(\s--force(-with-lease)?\b|\s-f\b|\s\+[\w/.-]+)/.test(t) ? "force-push" : "push";
  }
  if (/\bgit\b[^;&|]*\bbranch\b[^;&|]*(\s-d\b|\s-D\b|\s--delete\b)/.test(t)) return "branch-delete";
  if (/\bgit\b[^;&|]*\b(rebase|filter-branch|filter-repo|replace)\b/.test(t)) return "history-rewrite";
  if (/\bgit\b[^;&|]*\bcommit\b[^;&|]*--amend\b/.test(t)) return "history-rewrite";
  if (/\bgit\b[^;&|]*\breset\b[^;&|]*--hard\b/.test(t)) return "history-rewrite";
  if (/(^|[;&| ])(gh|glab)\s/.test(t)) return "hosting";
  return null;
}

const CONFIG_SURFACES = [
  /(^|\/)\.claude\/(agents|skills|rules|workflows|handoffs|reports)\//,
  /(^|\/)\.claude\/maestro\.json$/,
  /(^|\/)\.claude\/settings(\.local)?\.json$/,
  /(^|\/)plugins\/[^/]+\/(agents|skills|hooks|templates)\//,
  /(^|\/)(CLAUDE|AGENTS)\.md$/,
];

/** Does a changed path (repo-relative or absolute) belong to agents, skills, workflows, rules or settings? */
export function isConfigSurface(file: string): boolean {
  const p = file.replace(/\\/g, "/");
  return CONFIG_SURFACES.some((re) => re.test(p));
}

/** `298`: the tests affected by the change are green, the full verification is left to the landing. */
export const AFFECTED_GREEN = "affected-green";
export type ApprovableSuite = "green" | typeof AFFECTED_GREEN;

/**
 * `298`: `suite` as a value `stop` may be approved on, or null (escalate). The full verification runs once,
 * at the landing, so a commit or human-review stop also accepts `affected-green`; a merge, or a stop not
 * named, needs `green`.
 */
export function approvableSuite(suite: string | null | undefined, stop?: ApprovalStop): ApprovableSuite | null {
  const value = (suite ?? "").trim().toLowerCase();
  if (value === "green") return "green";
  return value === AFFECTED_GREEN && (stop === "commit" || stop === "human review") ? AFFECTED_GREEN : null;
}

export interface EscalationFacts {
  /** The tests on the commit (for a merge, the full verification on it): see `approvableSuite`. */
  suite?: string | null;
  scopeChange?: boolean;
  decisionConflict?: boolean;
  /** Git/hosting commands the stop would run, as text. */
  operations?: string[];
  /** Files the work changed. */
  changedPaths?: string[];
  securityFinding?: boolean;
  /** Redirects the manager has issued on the ticket, counting the one it is deciding now. */
  redirects?: number;
}

/** The escalation reasons that apply to `stop`, in list order; empty means the manager may decide alone. */
export function classifyEscalation(facts: EscalationFacts, stop?: ApprovalStop): EscalationReason[] {
  const out: EscalationReason[] = [];
  if (!approvableSuite(facts.suite, stop)) out.push("suite-not-green");
  if (facts.scopeChange) out.push("scope-change");
  if (facts.decisionConflict) out.push("decision-conflict");
  if ((facts.operations ?? []).some((op) => classifyGitOperation(op) !== null)) out.push("outward-git");
  if ((facts.changedPaths ?? []).some(isConfigSurface)) out.push("config-change");
  // `288`: anything a host session runs is the user's to approve, even when it is not a config surface.
  else if (classifyHostRun(facts.changedPaths ?? []).length) out.push("host-run-change");
  if (facts.securityFinding) out.push("security-finding");
  if ((facts.redirects ?? 0) >= 2) out.push("second-redirect");
  return out;
}

// ------------------------------------------------------------------ the user's answer (hook)

/** Marks the question the manager asks the user for an escalated stop. */
export function escalationMarker(task: string, stop: ApprovalStop): string {
  return `approval-escalation:${path.basename(task)}:${stopSlug(stop)}`;
}

const MARKER_RE = /approval-escalation:([^\s:]+\.md):(human-review|commit|merge)/;

export interface EscalationAnswer {
  task: string;
  stop: ApprovalStop;
  decision: ApprovalDecision | null;
  answer: string;
  /** `194`: the marked question as asked; a record needs it to name the pending commit. */
  question?: string;
}

/** One answer value: a label, a list of labels (multi-select) or an object carrying the label. */
function answerValue(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(answerValue);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["answer", "label", "value", "text"]) if (typeof o[k] === "string") return [o[k] as string];
  }
  return [];
}

/**
 * `219`: the pairs of a tool-result sentence such as
 * `User has answered your questions: "<question>"="Approve". You can now continue...`, or [] when the
 * text carries none (a bare label such as `Approve`).
 */
function quotedAnswers(text: string): string[] {
  const out: string[] = [];
  const re = /"(?:[^"\\]|\\.)*"\s*=\s*"((?:[^"\\]|\\.)*)"/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push((m[1] as string).replace(/\\(.)/g, "$1"));
  return out;
}

/**
 * The answer texts of a PostToolUse `tool_response`. The answer has come as an `answers` map keyed by
 * question text, as a bare string, as the result sentence above and as content blocks; all are read.
 * A shape none of these fits returns its JSON, which reads as no decision.
 */
function answerTexts(toolResponse: unknown, question: string): string[] {
  if (typeof toolResponse === "string") {
    const quoted = quotedAnswers(toolResponse);
    return quoted.length ? quoted : [toolResponse];
  }
  if (Array.isArray(toolResponse)) {
    const texts = toolResponse.flatMap((b) => answerTexts(b, question));
    return texts.length ? texts : [JSON.stringify(toolResponse)];
  }
  if (!toolResponse || typeof toolResponse !== "object") return [];
  const o = toolResponse as Record<string, unknown>;
  const answers = o.answers;
  if (answers && typeof answers === "object" && !Array.isArray(answers)) {
    const map = answers as Record<string, unknown>;
    const mine = answerValue(map[question]);
    if (mine.length) return mine;
    const all = Object.values(map).flatMap(answerValue);
    if (all.length) return all;
  }
  for (const k of ["content", "text", "result", "output", "answer"]) {
    if (typeof o[k] === "string" || Array.isArray(o[k])) {
      const texts = answerTexts(o[k], question);
      if (texts.length && texts[0] !== JSON.stringify(o[k])) return texts;
    }
  }
  return [JSON.stringify(toolResponse)];
}

/** `221`: the `"<question>"="<answer>"` pairs of a tool-result sentence, by question text. */
function quotedPairs(text: string, into: Map<string, string[]>): void {
  const re = /"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"/g;
  for (let m = re.exec(text); m; m = re.exec(text))
    into.set((m[1] as string).replace(/\\(.)/g, "$1"), [(m[2] as string).replace(/\\(.)/g, "$1")]);
}

/** `221`: the answers a tool response gives, by question text: an `answers` map or the result sentence's pairs. */
function pairedAnswers(toolResponse: unknown, into: Map<string, string[]> = new Map()): Map<string, string[]> {
  if (typeof toolResponse === "string") quotedPairs(toolResponse, into);
  else if (Array.isArray(toolResponse)) for (const b of toolResponse) pairedAnswers(b, into);
  else if (toolResponse && typeof toolResponse === "object") {
    const o = toolResponse as Record<string, unknown>;
    const answers = o.answers;
    if (answers && typeof answers === "object" && !Array.isArray(answers))
      for (const [k, v] of Object.entries(answers as Record<string, unknown>)) into.set(k, answerValue(v));
    for (const k of ["content", "text", "result", "output"])
      if (typeof o[k] === "string" || Array.isArray(o[k])) pairedAnswers(o[k], into);
  }
  return into;
}

/**
 * `221`: the answer texts for one marked question. With one marked question the response is read as
 * always. With several (two stops escalated in one call) the answer must be the one given to THAT
 * question; one that cannot be paired to it reads as no answer, never as another question's.
 */
function answersFor(toolResponse: unknown, question: string, marked: readonly unknown[]): string[] {
  return marked.length > 1 ? (pairedAnswers(toolResponse).get(question) ?? []) : answerTexts(toolResponse, question);
}

/**
 * Read the user's answer to a marked AskUserQuestion. `decision` is `approved` or `rejected` only
 * when every answer starts with the same option label, "Approve" or "Reject"; anything else
 * (free text, a mix, no answer) is null and records nothing.
 */
export function parseEscalationAnswer(toolInput: unknown, toolResponse: unknown): EscalationAnswer | null {
  return parseEscalationAnswers(toolInput, toolResponse)[0] ?? null;
}

export function parseEscalationAnswers(toolInput: unknown, toolResponse: unknown): EscalationAnswer[] {
  const questions = (toolInput as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(questions)) return [];
  const marked = questions.filter((q) => MARKER_RE.test(String((q as { question?: unknown })?.question ?? "")));
  const out: EscalationAnswer[] = [];
  for (const q of marked) {
    const text =
      typeof (q as { question?: unknown })?.question === "string" ? (q as { question: string }).question : "";
    const m = MARKER_RE.exec(text);
    if (!m) continue;
    const stop = normalizeStop((m[2] as string).replace(/-/g, " "));
    if (!stop) continue;
    const texts = answersFor(toolResponse, text, marked).map((t) => t.trim());
    // An answer is a decision only when it STARTS with the option label, so "do not approve" is not one.
    const decisions = new Set(
      texts.map((t) => (/^approve\b/i.test(t) ? "approved" : /^reject\b/i.test(t) ? "rejected" : null))
    );
    const only = decisions.size === 1 ? [...decisions][0] : null;
    out.push({ task: m[1] as string, stop, decision: only ?? null, answer: texts.join(" | "), question: text });
  }
  return out;
}

/** Does the question name `commit`, in full or abbreviated to at least 7 characters? */
export function questionNamesCommit(question: unknown, commit: string): boolean {
  if (typeof question !== "string") return false;
  return (question.match(/\b[0-9a-f]{7,64}\b/gi) ?? []).some((token) => sameCommit(token, commit));
}

function questionsOf(toolInput: unknown): unknown[] {
  const questions = (toolInput as { questions?: unknown } | null | undefined)?.questions;
  return Array.isArray(questions) ? questions : [];
}

/** Does this AskUserQuestion carry the manager's escalation marker? */
export function isEscalationQuestion(toolInput: unknown): boolean {
  return questionsOf(toolInput).some((q) => MARKER_RE.test(String((q as { question?: unknown })?.question ?? "")));
}

/**
 * `194`: a marked question that arrives with `answers` already filled in. The tool would take them as
 * the user's, so a session could answer for the user; the hook refuses the call.
 */
export function prefilledMarkedAnswer(toolInput: unknown): boolean {
  const answers = (toolInput as { answers?: unknown } | null | undefined)?.answers;
  if (answers === undefined || answers === null) return false;
  if (typeof answers === "object" && Object.keys(answers).length === 0) return false;
  return isEscalationQuestion(toolInput);
}

/** An option that turns an approval down. */
const DECLINES =
  /^(?:no\b|not\b|don'?t\b|do not\b|reject|decline|deny|cancel|request changes|hold\b|wait\b|later\b|skip\b|keep\b|stop\b|abort)/i;

/**
 * An option whose whole label says "commit" or "merge" the work: "Merge", "Merge now",
 * "Yes, commit", "Commit and report". "Merge both sides" or "Commit them" is a choice of another kind.
 */
function actsOnWork(stop: "commit" | "merge"): RegExp {
  return new RegExp(
    String.raw`^(?:yes,? )?(?:approve (?:and )?)?(?:commit and )?${stop}` +
      String.raw`(?: (?:it|now|this|the (?:task|branch|work|changes)|and (?:merge|report|continue)|(?:to|into) \S+|(?:the )?task-\d+))*` +
      String.raw`(?: \([^)]*\))?[.!]?$`,
    "i"
  );
}

/**
 * A question that puts the commit or the merge itself up for approval: a sentence or line that opens
 * with it ("Commit with this message?", "Merge <task> into main?", "OK to merge?", "Approve the
 * commit?"), or one about "this commit message" or "the merge plan". The word elsewhere in a
 * sentence ("should the loader merge the objects", "a pre-commit hook") is not.
 */
function asksFor(stop: "commit" | "merge"): RegExp[] {
  const verb = stop === "commit" ? "commit(?:ting)?" : "(?:commit and )?merg(?:e|ing)";
  const opening = String.raw`(?:^|[.?!:]\s+|\n\s*)`;
  const lead = String.raw`(?:(?:ok(?:ay)? to|ready to|proceed (?:with|to)|(?:should|shall|may|can) (?:i|we)|(?:do you )?(?:want|approve)(?: me to)?)(?: now)? (?:the |this )?)?`;
  const object = String.raw`(?=\s*[?:,]|\s*$| (?:it|now|this|these|and|with|into|all|pending|message\b|plan\b|changes\b|task\b|branch\b|work\b|of (?:task|branch|\x60|\d)|[\x60'"]?(?:task-\d|freeform-|\d{3}-)|(?:the|my|these) (?:task|branch|work|changes|worktree|files|pending|proposed)))`;
  const noun = stop === "commit" ? "commit message" : "merge plan";
  // The skills' own shape, `Merge <BRANCH> into <DEFAULT>?`: one word each, whatever the branch is called.
  const branches = String.raw` [^\s?]+ into [^\s?]+(?: now)?\s*\?`;
  return [
    new RegExp(`${opening}${lead}${verb}${stop === "merge" ? `(?:${object}|(?=${branches}))` : object}`, "i"),
    new RegExp(String.raw`\b(?:this|the) (?:proposed )?${noun}\b`, "i"),
  ];
}

/**
 * `194`: is this AskUserQuestion a worker's commit or merge approval prompt? Those stops are not plan
 * steps, so the gate reads the question itself, and only these shapes count, so that other questions
 * that mention a merge or a commit pass: an option that says to commit or merge the work next to one
 * that declines, or an "approve" / "yes" option under a question that asks for the commit or merge
 * (`asksFor`). Merge wins over commit. A marked escalation question is never one.
 */
export function classifyApprovalPrompt(toolInput: unknown): "commit" | "merge" | null {
  if (isEscalationQuestion(toolInput)) return null;
  const stops = ["merge", "commit"] as const;
  for (const q of questionsOf(toolInput)) {
    const item = q as { question?: unknown; options?: unknown } | null;
    const text = typeof item?.question === "string" ? item.question : "";
    const labels = (Array.isArray(item?.options) ? (item.options as unknown[]) : [])
      .map((o) => (typeof o === "string" ? o : (o as { label?: unknown } | null)?.label))
      .filter((l): l is string => typeof l === "string")
      .map((l) => l.trim());
    const declinable = labels.some((l) => DECLINES.test(l));
    const byLabel = declinable && stops.find((s) => labels.some((l) => actsOnWork(s).test(l)));
    if (byLabel) return byLabel;
    if (!labels.some((l) => /^(approve|yes)\b/i.test(l))) continue;
    const byText = stops.find((s) => asksFor(s).some((re) => re.test(text)));
    if (byText) return byText;
  }
  return null;
}

/** The words for a worker whose stop has no matching approval, or whose record answers it. */
export function approvalGuidance(
  check: ApprovalCheck,
  task: string,
  stop: ApprovalStop,
  route: ApprovalRoute = "manager-judges"
): string {
  const base = path.basename(task);
  if (check.ok)
    return check.record.source === "user"
      ? `The user's recorded answer approves the "${stop}" stop for ${base} on commit ${check.record.commit}. Do not ask the user again; carry the stop out.`
      : `A manager approval record covers the "${stop}" stop for ${base} on commit ${check.record.commit}. Do not ask the user; carry the stop out.`;
  // `338`: --file names the round's review or report file, so the manager reads exactly that file.
  const request = `node .claude/scripts/maestro-epic.cjs approval-request --task "${base}" --stop "${stop}" --commit <sha> --file <the round's review or report file>`;
  if (check.code === "no-commit")
    return (
      `Cannot check the approval record for the "${stop}" stop: ${check.reason}. Do not ask in this session and do not send a new request. ` +
      // `289`: a container (`manager-judges`) runs the project copy unsandboxed; a host session needs the
      // sandbox-excluded command, which only the printed form names.
      (route === "manager-judges"
        ? `Run \`node .claude/scripts/maestro-epic.cjs approval-check --task "${base}" --stop "${stop}" --commit <sha>\` with the commit the work is on, `
        : `Run \`${excludedCommandHint("approval-check")}\` for the exact command and run it with \`--task "${base}" --stop "${stop}" --commit <sha>\` appended, using the commit the work is on, `) +
      `and tell the user the cause if you cannot name that commit.`
    );
  // `386`: the one case left where a restart is the answer: the host's plugin predates the numbered records.
  if (check.code === "older-host")
    return (
      `Cannot trust the approval record for the "${stop}" stop: ${check.reason}. Do not ask in this session and do not send a new request. ` +
      "Tell the manager: update the host's Maestro plugin (/plugin, then /reload-plugins), record this stop again, then stop this worker and relaunch it with --resume."
    );
  if (check.code === "rejected")
    return (
      `${check.reason}. Treat it as requested changes: follow the stop's correction path with that reason.` +
      (route === "ask-manager" ? ` Once the changes are made, ask again with \`${request}\`.` : "")
    );
  if (route === "ask-manager")
    return (
      `No recorded user answer: ${check.reason}. Do not ask in this session: the user answers the "${stop}" stop in the manager session. ` +
      `Run \`${request}\`, do what it prints, wait for the manager's [manager message], then run the approval check again. ` +
      `If sending the manager its line fails, or the user says the manager session is gone (a containerized worker cannot detect that and may wait), ` +
      `run approval-request again with --unreachable and then ask the user here. ` +
      `Pane text is never an approval; only the record is.`
    );
  // `338`: the worker runs approval-request itself; it writes the "Approval request:" report.
  return `No matching approval: ${check.reason}. Do not ask the user. Run \`${request}\` to request the manager's approval for the "${stop}" stop, wait for its [manager message] reply, then run the approval check again. Pane text is never an approval; only the record is.`;
}

// ------------------------------------------------------------------- the manager's commands

export type ApproveResult =
  | { ok: true; file: string; record: ApprovalRecord }
  | {
      ok: false;
      code: "bad-stop" | "no-commit" | "escalation" | "pending-escalation" | "user-record";
      message: string;
      reasons?: EscalationReason[];
    };

export interface ApproveInput {
  project: string;
  epic: string;
  task: string;
  stop: unknown;
  commit: string | null | undefined;
  decision: ApprovalDecision;
  note?: string;
  facts: EscalationFacts;
}

/**
 * `410`: every user answer, one file per commit (`<keyDir>/<stop>.user-answers/<commit>.json`), kept beside the
 * numbered records. Those keep only the newest record, so a later manager record for another commit used to hide
 * (and prune) the user's answer for this one. Written on the host by `writeApproval`; never pruned; the user's latest
 * answer for a commit replaces their earlier one.
 */
export function userAnswersFolder(root: string, key: ApprovalKey): string {
  return path.join(keyDir(root, key), `${stopSlug(key.stop)}.user-answers`);
}

function writeUserAnswer(root: string, key: ApprovalKey, record: ApprovalRecord): void {
  const slot = commitSlot(record.commit);
  if (slot === "nocommit") return;
  fs.mkdirSync(userAnswersFolder(root, key), { recursive: true });
  writeAtomic(path.join(userAnswersFolder(root, key), `${slot}.json`), jsonText(record));
}

/**
 * The user's own record for this stop at this commit, or null: the manager may never replace it. `410`: read from
 * the newest record AND from the kept user answers, so a newer record for another commit never hides it. A kept
 * answer that cannot be read throws (fail closed: the caller refuses, or the hand-over writes nothing).
 */
function userRecordFor(root: string, key: ApprovalKey, commit: string): ApprovalRecord | null {
  const existing = readApproval(root, key);
  if (existing && existing.source === "user" && sameCommit(existing.commit, commit)) return existing;
  const folder = userAnswersFolder(root, key);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(`the user's kept answers for this stop cannot be read (${folder})`);
  }
  for (const name of names) {
    const m = /^([0-9a-f]{7,64})\.json$/.exec(name);
    if (!m || !sameCommit(m[1], commit)) continue;
    const file = path.join(folder, name);
    let record: unknown;
    try {
      if (!fs.lstatSync(file).isFile()) throw new Error("not a file");
      record = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      throw new Error(`the user's kept answer ${file} cannot be read`);
    }
    const r = record as Partial<ApprovalRecord> | null;
    if (
      !r ||
      r.source !== "user" ||
      !sameCommit(r.commit, commit) ||
      (r.decision !== "approved" && r.decision !== "rejected")
    )
      throw new Error(`the user's kept answer ${file} is not a user record for this commit`);
    return r as ApprovalRecord;
  }
  return null;
}

/**
 * The manager's own decision (`source: "manager"`). A rejection is always recorded. An approval is
 * refused when any escalation reason applies, or while an escalation for the same stop awaits the
 * user's answer: those can only be answered by the user, through the AskUserQuestion hook.
 */
export function approveStop(root: string, input: ApproveInput): ApproveResult {
  const stop = normalizeStop(input.stop);
  if (!stop)
    return {
      ok: false,
      code: "bad-stop",
      message: `"${String(input.stop)}" is not a stop (one of ${APPROVAL_STOPS.join(", ")})`,
    };
  const commit = (input.commit ?? "").trim();
  if (!commit)
    return { ok: false, code: "no-commit", message: "a record names the commit it covers: pass --commit <sha>" };
  const key: ApprovalKey = { project: input.project, epic: input.epic, task: input.task, stop };
  const settled = userRecordFor(root, key, commit);
  if (settled)
    return {
      ok: false,
      code: "user-record",
      message: `not recorded: the user already answered this stop at this commit (${settled.decision}). Only a new commit reopens it.`,
    };
  if (input.decision === "approved") {
    const reasons = classifyEscalation(input.facts, stop);
    const leftToLanding = (input.facts.suite ?? "").trim().toLowerCase() === AFFECTED_GREEN;
    if (reasons.length)
      return {
        ok: false,
        code: "escalation",
        reasons,
        message:
          `not approved: ${reasons.map((r) => ESCALATION_TEXT[r]).join("; ")}. This needs the user, not you. ` +
          (reasons.includes("suite-not-green") && leftToLanding
            ? `${AFFECTED_GREEN} covers the commit and human review stops only: a merge needs the full verification green on this exact commit, so wait for the worker's tested run. `
            : "") +
          (reasons.includes("suite-not-green") && !leftToLanding
            ? `A red suite is never approved, whatever the attempt count: run suite-failed --task ${path.basename(input.task)} --kind <worker-broke|temporary|preexisting|weakens|security|push> to route it (back to the worker once, a rerun once, otherwise the user). `
            : "") +
          `Run approval-escalate --task ${path.basename(input.task)} --stop "${stop}" --commit ${commit} --reason ${reasons[0]}, ask the user the question it prints, and the hook records their answer.`,
      };
    const pending = readPendingEscalation(root, key);
    if (pending)
      return {
        ok: false,
        code: "pending-escalation",
        message: `not approved: an escalation (${pending.reason}) for this stop awaits the user's answer. Only that answer can approve it.`,
      };
  }
  const { file, record } = writeApproval(root, {
    ...key,
    commit,
    decision: input.decision,
    note: input.note,
    source: "manager",
    suite: input.decision === "approved" ? (approvableSuite(input.facts.suite, stop) ?? undefined) : undefined,
  });
  return { ok: true, file, record };
}

/** Record that the stop needs the user, and build the question the manager must ask (marker included). */
export function escalateStop(
  root: string,
  input: {
    project: string;
    epic: string;
    task: string;
    stop: unknown;
    commit: string | null | undefined;
    reason: unknown;
  }
): { ok: true; file: string; question: string } | { ok: false; message: string } {
  const stop = normalizeStop(input.stop);
  if (!stop)
    return { ok: false, message: `"${String(input.stop)}" is not a stop (one of ${APPROVAL_STOPS.join(", ")})` };
  if (!isEscalationReason(input.reason))
    return {
      ok: false,
      message: `"${String(input.reason)}" is not an escalation reason (one of ${ESCALATION_REASONS.join(", ")})`,
    };
  const commit = (input.commit ?? "").trim();
  if (!commit) return { ok: false, message: "pass --commit <sha>" };
  const key: ApprovalKey = { project: input.project, epic: input.epic, task: input.task, stop };
  const answered = userRecordFor(root, key, commit);
  // `194`: a worker that made the changes the user asked for may ask again at the same commit (its
  // work may not be committed yet). Only the user can answer the new question.
  if (answered && !(answered.decision === "rejected" && input.reason === "user-approval"))
    return { ok: false, message: "the user already answered this stop at this commit; only a new commit reopens it" };
  // The user's answer is the only thing that settles it: drop a stale record from an earlier round (`386`: and a
  // tombstone, so a container never reads the dropped record from the numbered files).
  fs.rmSync(approvalFile(root, key), { force: true });
  writeRecordTombstone(approvalRecordsFolder(root, key));
  const { file } = writePendingEscalation(root, key, commit, input.reason);
  const question =
    `[${escalationMarker(input.task, stop)}] Approve the "${stop}" stop of ${path.basename(input.task)} at commit ${commit}? ` +
    `It needs you because ${ESCALATION_TEXT[input.reason]}.`;
  return { ok: true, file, question };
}

/**
 * The AskUserQuestion hook's write: turn the user's answer to a marked question into a signed `user`
 * record. Needs a pending escalation for that task and stop, whose commit the question names; with
 * none, or an answer that is not a clear Approve / Reject, nothing is written.
 */
export function recordUserAnswer(
  root: string,
  input: { project: string; epic: string; answer: EscalationAnswer; keysDir: string }
): { ok: true; file: string; commit: string } | { ok: false; message: string } {
  const { answer } = input;
  if (!answer.decision) return { ok: false, message: "the answer is not a clear Approve or Reject" };
  const key: ApprovalKey = { project: input.project, epic: input.epic, task: answer.task, stop: answer.stop };
  const pending = readPendingEscalation(root, key);
  if (!pending) return { ok: false, message: "no escalation is pending for this stop" };
  if (!questionNamesCommit(answer.question, pending.commit))
    return { ok: false, message: `the question does not name the pending commit ${pending.commit}` };
  const { file } = writeApproval(root, {
    ...key,
    commit: pending.commit,
    decision: answer.decision,
    note: answer.decision === "rejected" ? answer.answer : undefined,
    source: "user",
    escalation: pending.reason,
    answer: answer.answer,
    signWith: ensureSigningKey(input.keysDir, root),
  });
  return { ok: true, file, commit: pending.commit };
}

// ------------------------------------------------------------- the merge turn's hand-over (`410`)

/**
 * `410`: what giving a Docker worker the merge turn did about its commit approval. `written`: a manager
 * record for the branch tip, following the commit approval at `follows`. `covered`: the last commit-stop
 * approval already names the tip, so nothing was written. `not-written`: a condition failed or a fact
 * could not be read. `failed`: every condition held, but the write threw (a sandboxed session).
 */
export type HandOverResult =
  | { kind: "written"; file: string; commit: string; follows: string }
  | { kind: "covered"; commit: string }
  | { kind: "not-written"; reason: string }
  | { kind: "failed"; reason: string };

export interface HandOverInput {
  project: string;
  /** The approval key's epic, as `approve` and `approval-check` read it (`epicOfTask`); null for none. */
  epic: string | null;
  task: string;
  /** The task's worker is recorded, unfinished, and the host launch record says Docker. Null: unreadable. */
  dockerWorker: boolean | null;
  /** The worker's approval route (`approvalRouteForTask`); null when it could not be read. */
  route: ApprovalRoute | null;
  /** The caller is the epic's recorded manager, by `approve`'s own check; null when it could not be told. */
  callerIsManager: boolean | null;
  /** A checkout of the repository on the host, where git reads the task branch. */
  repo: string;
  git: GitRead;
}

const HEX_ID = /^[0-9a-f]{7,64}$/i;

/**
 * `410`: when the manager gives a Docker worker the merge turn, record the ordinary commit approval for the
 * tip of the task's branch, so the worker needs no request before it merges the handed commit. The landing gate
 * is unchanged: it accepts that merge only under a commit approval record for the exact tip, and the turn itself
 * never stands in for one (a worker can write the epic's state and the turn files, never this folder).
 *
 * Written only when every fact is read and holds: a recorded Docker worker whose route lets the manager judge
 * its stops; the epic's recorded manager calling; the last commit-stop record an approval (a valid one: a user
 * record must be signed); no pending escalation for the stop; and the tip either that approved commit (then
 * `covered`: nothing new) or the single commit made directly on top of it (one parent, the approved commit). The
 * new record keeps the suite of the approval it follows. Anything else writes nothing and says why.
 */
export function handOverCommitApproval(root: string, input: HandOverInput): HandOverResult {
  try {
    return handOver(root, input);
  } catch (err) {
    return {
      kind: "not-written",
      reason: `a fact could not be read (${err instanceof Error ? err.message : String(err)})`,
    };
  }
}

function handOver(root: string, input: HandOverInput): HandOverResult {
  const no = (reason: string): HandOverResult => ({ kind: "not-written", reason });
  if (input.dockerWorker === null) return no("whether the task's worker is a Docker worker could not be read");
  if (!input.dockerWorker)
    return no("the task's worker is not a recorded Docker worker (a host worker's approvals stay the user's)");
  if (input.route === null) return no("the worker's approval route could not be read");
  if (input.route !== "manager-judges")
    return no("the worker's approval route does not let the manager judge its stops");
  if (input.callerIsManager === null)
    return no("whether this session is the epic's recorded manager could not be told");
  if (!input.callerIsManager) return no("this session is not the epic's recorded manager");
  if (!input.epic) return no("the task belongs to no epic");
  const branch = worktreeBranchFor(input.task);
  if (!branch) return no("the task has no number, so it has no branch");
  const key: ApprovalKey = { project: input.project, epic: input.epic, task: input.task, stop: "commit" };
  // The host's view: the CLI refuses to run this in a worker container.
  const last = readApprovalState(root, key, false);
  if (last.state === "none") return no("there is no earlier commit approval for this task");
  if (last.state !== "ok") return no("the last commit-stop record could not be read");
  const pending = readPendingEscalationState(root, key, false);
  if (pending.state === "ok") return no("an escalation of the commit stop awaits the user's answer");
  if (pending.state !== "none") return no("the commit stop's pending escalation could not be read");
  const approvedAt = last.value.commit;
  if (typeof approvedAt !== "string" || !HEX_ID.test(approvedAt.trim()))
    return no("the last commit-stop record names no commit");
  const judged = findApproval(root, key, approvedAt.trim());
  if (!judged.ok)
    return no(
      judged.code === "rejected"
        ? "the last commit-stop record is a rejection"
        : `the last commit-stop record is not a valid approval (${judged.reason})`
    );
  const tip = input.git(input.repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`]);
  const approved = input.git(input.repo, ["rev-parse", "--verify", "--quiet", `${approvedAt.trim()}^{commit}`]);
  if (!tip || !HEX_ID.test(tip)) return no(`the tip of ${branch} could not be read`);
  if (!approved || !HEX_ID.test(approved)) return no(`the approved commit ${approvedAt.trim()} could not be read`);
  if (tip === approved) return { kind: "covered", commit: tip };
  const line = input.git(input.repo, ["rev-list", "--parents", "-n", "1", tip]);
  const ids = line?.trim().split(/\s+/) ?? [];
  if (ids[0] !== tip) return no(`the parents of ${branch}'s tip could not be read`);
  const parents = ids.slice(1);
  if (parents.length !== 1)
    return no(
      `the tip of ${branch} (${tip}) is ${parents.length ? "a merge commit" : "a root commit"}, not a single commit on top of the approved ${approved}`
    );
  if (parents[0] !== approved)
    return no(
      `the tip of ${branch} (${tip}) is more than one commit past the approved ${approved}, or not on top of it`
    );
  // `approve`'s own rule: the manager never replaces the user's answer for this commit.
  if (userRecordFor(root, key, tip)) return no(`the user already answered the commit stop at ${tip}`);
  const prev = judged.record;
  try {
    const { file } = writeApproval(root, {
      ...key,
      commit: tip,
      decision: "approved",
      source: "manager",
      suite: approvableSuite(prev.suite, "commit") ?? undefined,
      note: `recorded by the merge turn hand-over: the branch tip is the one commit on top of ${approved}, whose commit approval (${prev.source}) it follows`,
    });
    return { kind: "written", file, commit: tip, follows: approved };
  } catch (err) {
    return { kind: "failed", reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * `410`: the plain `merge-turn` command never writes an approval record (it is not sandbox-excluded): its outcome
 * names the pinned `approve --merge-turn` form that does.
 */
export function plainMergeTurnHandOver(task: string, base: string): HandOverResult {
  const args = `--merge-turn ${path.basename(task)} --base ${base}`;
  return {
    kind: "not-written",
    reason: `merge-turn records no approval; give the turn with \`${excludedCommandHint("approve", args)}\` (it prints the pinned approve command; run that) to record it`,
  };
}

/** `410`: the one request a worker sends when no record came with its turn (`approvalGuidance`'s form). */
function commitRequestHint(task: string): string {
  return `approval-request --task "${path.basename(task)}" --stop "commit" --commit <sha>`;
}

/** `410`: the manager's line for the hand-over's outcome. */
export function handOverManagerLine(result: HandOverResult, task: string): string {
  const base = path.basename(task);
  const asToday = `The worker requests the commit approval as before (${commitRequestHint(base)}): judge it as usual.`;
  switch (result.kind) {
    case "written":
      return `Maestro epic: commit approval recorded for ${base} at its branch tip ${result.commit}, following the commit approval at ${result.follows} (${result.file}). The worker sends no commit approval request before it merges.`;
    case "covered":
      return `Maestro epic: the commit approval at ${result.commit} already covers ${base}'s branch tip; nothing new was recorded.`;
    case "not-written":
      return `Maestro epic: no commit approval was recorded with the turn: ${result.reason}. ${asToday}`;
    case "failed":
      return `Maestro epic: the turn is given, but its commit approval could NOT be recorded: ${result.reason}. ${asToday}`;
  }
}

/** `410`: the sentence typed to the worker before its steps. */
export function handOverWorkerLead(result: HandOverResult, task: string): string {
  if (result.kind === "written" || result.kind === "covered")
    return `A commit approval for your branch tip ${result.commit} is recorded with this turn, so step (1)'s check passes with no request.`;
  return `No commit approval was recorded with this turn: when step (1)'s check fails, request it (${commitRequestHint(task)}) as before.`;
}
