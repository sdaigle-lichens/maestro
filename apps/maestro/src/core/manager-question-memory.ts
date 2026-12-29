// `436` A2: the open-question memory of each manager session, shared by the rail badge and the manager page.
//
// Right after a channel event is appended to a manager's transcript, the SDK's `getSessionMessages` returns an
// OLDER view of the conversation for a few seconds. Cause, traced in the SDK (0.3.241) and reproduced in a test:
// the reader takes the newest leaf entry, walks up to the nearest user or assistant entry and drops it when it is
// `isMeta`; a channel event is an `isMeta` user entry, so the main chain's leaf is dropped and an older side
// leaf (an attachment's branch, say) wins. The reader recovers once a non-meta entry follows. In that view the
// newest question is missing, or an earlier typed reply looks newest, or a previous question looks open again.
//
// So the app remembers, per manager key and session id, the newest marked question it has seen and whether it was
// closed. A question only missing from a read stays open; it closes only on evidence newer than the question (a
// typed reply or a free-text menu answer, `closingIndexes`) or when a newer marked question replaces it. An older
// view never brings back a previous or an answered question. A new session id starts empty. Memory only.
// Limit: an app opened during those few seconds has no memory yet, so the question can be missing until the next
// read. A pick still needs a fresh read that contains the question (`pickManagerOption`).

import {
  closingIndexes,
  isMarkedQuestion,
  messageId,
  newestQuestionIndex,
  type ManagerMessage,
  type QuestionObservation,
  type QuestionTracker,
  type RememberedQuestion,
} from "./managers.js";

interface Remembered extends RememberedQuestion {
  closed: boolean;
}

interface SessionMemory {
  sessionId: string;
  question: Remembered | null;
  /** The newest entry time any read of this session showed, in ms; null while no read had one. */
  newestAt: number | null;
}

export interface QuestionMemoryOptions {
  /**
   * Called after each read with whether it looked older than one seen before; main's early re-read
   * (`olderViewRereads`, managers-live-updates.ts) schedules a bounded re-read on `true` and resets on `false`.
   */
  onView?: (key: string, olderView: boolean) => void;
}

/** An entry's `timestamp` in ms, or null when it has none or it does not parse. */
export function entryTime(m: ManagerMessage): number | null {
  if (typeof m.timestamp !== "string" || m.timestamp === "") return null;
  const t = Date.parse(m.timestamp);
  return Number.isFinite(t) ? t : null;
}

/** The newest entry time in a read, or null when no entry has one. */
function newestTime(messages: ManagerMessage[]): number | null {
  let newest: number | null = null;
  for (const m of messages) {
    const t = entryTime(m);
    if (t !== null && (newest === null || t > newest)) newest = t;
  }
  return newest;
}

/** Whether the read's question `index` is newer than the remembered one. */
function isNewerQuestion(messages: ManagerMessage[], index: number, remembered: Remembered, older: boolean): boolean {
  // The remembered question appears earlier in this same read: this one came after it.
  if (messages.slice(0, index).some((m, i) => isMarkedQuestion(m) && messageId(m, i) === remembered.id)) return true;
  const at = entryTime(messages[index] as ManagerMessage);
  if (at !== null && remembered.at !== null) return at > remembered.at;
  return !older;
}

/** Closes `remembered` when this read holds closing evidence timed after the question. */
function closeOnNewerEvidence(remembered: Remembered, messages: ManagerMessage[]): void {
  if (remembered.closed || remembered.at === null) return;
  const asked = remembered.at;
  remembered.closed = closingIndexes(messages, -1).some((i) => {
    const t = entryTime(messages[i] as ManagerMessage);
    return t !== null && t > asked;
  });
}

/** `436` A2: one memory for the whole app (main holds it); tests make their own. */
export function createQuestionMemory(opts: QuestionMemoryOptions = {}): QuestionTracker {
  const sessions = new Map<string, SessionMemory>();

  const openOf = (memory: SessionMemory | undefined): RememberedQuestion | null =>
    memory?.question && !memory.question.closed
      ? { id: memory.question.id, message: memory.question.message, at: memory.question.at }
      : null;

  return {
    observe(key, sessionId, messages): QuestionObservation {
      let memory = sessions.get(key);
      if (!memory || memory.sessionId !== sessionId) {
        memory = { sessionId, question: null, newestAt: null };
        sessions.set(key, memory);
      }
      const viewNewest = newestTime(messages);
      const older = memory.newestAt !== null && (viewNewest === null || viewNewest < memory.newestAt);
      if (viewNewest !== null && (memory.newestAt === null || viewNewest > memory.newestAt))
        memory.newestAt = viewNewest;

      const index = newestQuestionIndex(messages);
      const remembered = memory.question;
      if (index >= 0) {
        const message = messages[index] as ManagerMessage;
        const id = messageId(message, index);
        const closedHere = closingIndexes(messages, index).length > 0;
        if (!remembered || remembered.id === id)
          memory.question = {
            id,
            message,
            at: entryTime(message),
            closed: (remembered?.closed ?? false) || closedHere,
          };
        else if (isNewerQuestion(messages, index, remembered, older))
          memory.question = { id, message, at: entryTime(message), closed: closedHere };
        else closeOnNewerEvidence(remembered, messages);
      } else if (remembered) closeOnNewerEvidence(remembered, messages);

      const question = openOf(memory);
      const inView = question
        ? messages.findIndex((m, i) => isMarkedQuestion(m) && messageId(m, i) === question.id)
        : -1;
      opts.onView?.(key, older);
      return { question, inView, olderView: older };
    },
    open(key, sessionId) {
      const memory = sessions.get(key);
      return memory && memory.sessionId === sessionId ? openOf(memory) : null;
    },
  };
}
