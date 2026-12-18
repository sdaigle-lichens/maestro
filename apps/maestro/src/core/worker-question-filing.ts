// `338`: the worker-question gate files a covered worker's refused `AskUserQuestion` for the manager itself,
// so the worker does not write a question file and run `question` by hand. Every question of a
// multi-question call is filed. The texts are in worker-question-gate.ts.
// `342`: a question is filed straight into the inbox with `writeQuestionText`, under a key made from the
// task and the question's text, never as a file in the worktree's notes/ folder (no untracked file is
// left behind). The key is how a re-ask is told apart from a new question: the same question asked again
// while it waits, after a filed refusal or after a call that failed part-way, returns the waiting id.

import { createHash } from "node:crypto";
import path from "node:path";

import { epicOfTask, writeQuestionText } from "./epics.js";
import {
  askedQuestions,
  filedQuestionsReason,
  partlyFiledQuestionsReason,
  questionFileText,
  type AskedQuestion,
} from "./worker-question-gate.js";

/**
 * `342`: the key one asked question is filed under: the task's file name and the question's text with case
 * and runs of whitespace folded, hashed. The header and options are left out, so a re-ask that only
 * changes those is the same question.
 */
export function workerQuestionKey(task: string, question: string): string {
  const folded = question.trim().replace(/\s+/g, " ").toLowerCase();
  const hash = createHash("sha256")
    .update(`${path.basename(task)}\n${folded}`)
    .digest("hex")
    .slice(0, 16);
  return `AskUserQuestion ${hash}`;
}

/** `342`: what filing a call's questions did: the ids filed (or already waiting), and the questions not filed. */
export interface QuestionFiling {
  /** Inbox ids, in question order, each once. */
  ids: string[];
  /** The questions whose filing failed, in order. */
  unfiled: AskedQuestion[];
}

/**
 * `342`: files each question of `toolInput` on its own and never throws. A question that fails is listed
 * in `unfiled`, and the next one is still tried. A task in no epic files nothing (every question unfiled).
 */
export function fileWorkerQuestionsEach(
  projectRoot: string,
  task: string,
  toolInput: unknown,
  sender?: string
): QuestionFiling {
  const out: QuestionFiling = { ids: [], unfiled: [] };
  for (const q of askedQuestions(toolInput)) {
    try {
      const written = writeQuestionText(
        projectRoot,
        task,
        questionFileText(q),
        workerQuestionKey(task, q.question),
        sender
      );
      if (!written) out.unfiled.push(q);
      else if (!out.ids.includes(written.id)) out.ids.push(written.id);
    } catch {
      out.unfiled.push(q);
    }
  }
  return out;
}

/**
 * `338`: files each question of `toolInput` and returns the inbox ids, oldest first. Throws when there is
 * nothing to file, the task is in no epic, or a filing fails; a question filed before a later one failed
 * stays filed, and asking again files it under the same id (`342`). `_stamp` is no longer used: no file
 * is written to the worktree any more.
 */
export function fileWorkerQuestions(
  projectRoot: string,
  task: string,
  toolInput: unknown,
  sender?: string,
  _stamp?: number
): string[] {
  if (!askedQuestions(toolInput).length) throw new Error("the AskUserQuestion input holds no question to file");
  if (!epicOfTask(projectRoot, path.basename(task)))
    throw new Error(`task "${path.basename(task)}" belongs to no epic`);
  const { ids, unfiled } = fileWorkerQuestionsEach(projectRoot, task, toolInput, sender);
  if (unfiled.length) throw new Error(`${unfiled.length} question(s) for "${path.basename(task)}" could not be filed`);
  return ids;
}

/**
 * `342`: the hook's whole denial for a refused question from a covered worker. It never throws. Everything
 * filed: `filedQuestionsReason`. Nothing filed: `refusal` (the manual `question` path), unchanged. Some
 * filed: the filed ids, and the manual path for the unfiled questions only, named.
 */
export function questionGateDenial(
  projectRoot: string,
  task: string,
  toolInput: unknown,
  refusal: string,
  sender?: string
): string {
  try {
    const base = path.basename(task);
    const { ids, unfiled } = fileWorkerQuestionsEach(projectRoot, task, toolInput, sender);
    if (!ids.length) return refusal;
    if (!unfiled.length) return filedQuestionsReason(base, ids);
    return partlyFiledQuestionsReason(
      base,
      ids,
      unfiled.map((q) => q.question)
    );
  } catch {
    return refusal;
  }
}
