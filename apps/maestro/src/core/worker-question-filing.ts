// `338`: the worker-question gate files a covered worker's refused `AskUserQuestion` for the manager itself,
// so the worker does not write a question file and run `question` by hand. One fresh file per question
// (never the shared `<task>.question.md`: `writeQuestion` treats the same source file as a re-send), and
// every question of a multi-question call is filed. The texts are in worker-question-gate.ts.

import fs from "node:fs";
import path from "node:path";

import { writeQuestion } from "./epics.js";
import { askedQuestions, questionFileText } from "./worker-question-gate.js";

/**
 * Writes each question of `toolInput` to its own new file under the session root's
 * `.claude/maestro-tasks/notes/` and files it with `writeQuestion`. Returns the inbox ids, oldest first.
 * Throws when there is nothing to file, the task is in no epic, or a write fails: the hook then falls
 * back to today's refusal text. A question filed before a later one failed stays filed.
 */
export function fileWorkerQuestions(
  projectRoot: string,
  task: string,
  toolInput: unknown,
  sender?: string,
  stamp: number = Date.now()
): string[] {
  const questions = askedQuestions(toolInput);
  if (!questions.length) throw new Error("the AskUserQuestion input holds no question to file");
  const base = path.basename(task).replace(/\.md$/, "");
  const dir = path.join(projectRoot, ".claude", "maestro-tasks", "notes");
  fs.mkdirSync(dir, { recursive: true });
  return questions.map((q, i) => {
    const file = path.join(dir, `${base}.question-${stamp}-${i + 1}.md`);
    fs.writeFileSync(file, questionFileText(q), { flag: "wx" });
    const written = writeQuestion(projectRoot, task, file, sender);
    if (!written) throw new Error(`task "${path.basename(task)}" belongs to no epic`);
    return written.id;
  });
}
