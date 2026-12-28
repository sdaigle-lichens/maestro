// `420`: the test record of a task in no epic. `maestro-task-status.cjs tested` writes it, and a merge that runs as a
// host task reads it, under exactly the rule an epic's task uses (`planHostVerify`: a green record, and merged code
// identical to the recorded commit apart from bookkeeping; any doubt runs the suite).
//
// Where: `<main>/.claude/maestro-tasks/tested/<task>.json`, one small git-ignored file per task. Never the tracker's
// tracked status.json: the merge rebuilds that file before it reads the record, and a change to it can block switching
// back to the default branch. The folder gets its own `*` .gitignore as it is created (the claims/ mechanism, which
// covers a project installed before the install's ignore line existed).
//
// Never read for a Docker task: its merge goes through `planTrust` with `readTestRecord`, which has no record for a
// task in no epic, so it is still refused whatever file exists here. fs/path only.
import fs from "node:fs";
import path from "node:path";
import { parseTestRecord, type TestRecord } from "./merge-trust.js";
import { TASKS_SUBDIR } from "./tasks.js";

export const LONE_TEST_RECORD_DIR = "tested";

/** The folder of the records, relative to the project root. */
export const LONE_TEST_RECORD_REL = `${TASKS_SUBDIR}/${LONE_TEST_RECORD_DIR}`;

/** The record file of `task` (a file name or a path to one). */
export function loneTestRecordPath(projectRoot: string, task: string): string {
  return path.join(projectRoot, LONE_TEST_RECORD_REL, `${path.basename(task)}.json`);
}

/** The task's record, or null when there is none or it is not a record (a hand edit, a folder, a link). */
export function readLoneTestRecord(projectRoot: string, task: string): TestRecord | null {
  const file = loneTestRecordPath(projectRoot, task);
  try {
    if (!fs.lstatSync(file).isFile()) return null;
    return parseTestRecord(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

/** Writes the task's record (replacing an older one in one rename), creating the folder and its `*` .gitignore. */
export function recordLoneTestRecord(projectRoot: string, task: string, record: TestRecord): string {
  const file = loneTestRecordPath(projectRoot, task);
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`);
  fs.renameSync(tmp, file);
  return file;
}
