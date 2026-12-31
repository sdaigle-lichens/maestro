// `443`: a chat view's Log tab and the sidebar's "Other sessions" under `?project=maestro`. The tool lines are
// this repo's own log (paths shortened); the dispatch/handoff pair is invented, since the real logs here hold only
// main-session lines.
import { maestroRoot } from "./projects";

const logEntry = (ts: string, log: string, ctx_pct?: number) => ({
  ts: `2026-10-11T${ts}Z`,
  origin: "main_session",
  log,
  ...(ctx_pct ? { ctx_pct, ctx_model: "claude-sonnet-5-5" } : {}),
});

const liveSession = {
  projectRoot: maestroRoot,
  sessionId: "e6541355-c9b2-43ee-9c84-d19c6ae7dd50",
  entries: [
    logEntry("20:40:29.508", "Bash(git fetch origin main)"),
    logEntry("20:40:32.914", "Bash(git status -sb)"),
    logEntry("20:40:34.438", "Bash(git merge origin/main)", 8.6),
    logEntry("20:40:36.422", "Bash(git diff --diff-filter=U)", 8.7),
    logEntry("20:40:44.488", "Edit(apps/maestro/src/renderer/src/routes/maestro.tsx)", 11.5),
    logEntry("20:40:52.306", "Edit(apps/maestro/vitest.config.ts)", 12.6),
    {
      ts: "2026-10-11T20:41:00.000Z",
      origin: "subagent",
      kind: "dispatch",
      agent: "frontend",
      agent_id: "a1f3c9",
      log: "dispatch frontend",
      input: "Resolve the merge conflicts in the renderer routes, keeping both sides' dev-stub changes.",
      offered_skills: { loaded: ["electron-shell-invariants"], referenced: ["workflow-view"] },
      ctx_pct: 13.1,
      ctx_model: "claude-sonnet-5-5",
    },
    {
      ts: "2026-10-11T20:41:24.000Z",
      origin: "subagent",
      kind: "handoff",
      agent: "frontend",
      agent_id: "a1f3c9",
      status: "success",
      label: null,
      log: "handoff frontend",
      output: "Conflicts resolved in 3 files; typecheck passes.",
      ctx_pct: 15.2,
      ctx_model: "claude-sonnet-5-5",
    },
    logEntry("20:41:32.813", "Bash(pnpm --filter maestro format)", 15.9),
    logEntry("20:41:47.068", "Bash(pnpm --filter maestro typecheck)", 15.9),
    logEntry("20:42:05.454", "Bash(pnpm --filter maestro test)", 20.5),
  ],
};

const otherSession = {
  id: liveSession.sessionId,
  sessionId: liveSession.sessionId,
  name: "Merge origin/main into feat/use-design-plugin",
  projectRoot: maestroRoot,
  projectName: "maestro",
  worktree: null,
  paneId: null,
  state: "live" as const,
  color: "#2563eb",
};

export const sessionLog = {
  sessionLog: {
    open: async () => ({ ok: true, token: 1 }),
    close: async () => undefined,
    subscribe: (h: { onInit: (p: { token: number; entries: unknown[]; truncated: boolean }) => void }) => {
      const timer = setTimeout(() => h.onInit({ token: 1, entries: liveSession.entries, truncated: false }), 0);
      return () => clearTimeout(timer);
    },
  },
  sessions: {
    other: async () => ({ herdr: "unavailable", sessions: [otherSession] }),
    otherConversation: async () => ({
      ok: true,
      conversation: {
        session: otherSession,
        readable: true,
        unreadableReason: null,
        // `454`: the stub session has no herdr pane, so its reply box shows why it is off.
        canReply: false,
        replyBlockedReason: "Replies are off: this session has no herdr pane.",
        // `459`: herdr does not say the stub session is blocked, so it has no prompt card.
        prompt: null,
        entries: [
          { kind: "user", id: "u1", text: "Merge origin/main and resolve the conflicts." },
          { kind: "worker", id: "w1", text: "Conflicts resolved in 3 files; typecheck passes." },
        ],
        omittedEntries: 0,
      },
    }),
    reply: async () => ({
      ok: false,
      reason: "not-live",
      message: "This session has no herdr pane. Nothing was sent.",
    }),
    answer: async () => ({
      ok: false,
      reason: "not-live",
      message: "This session has no herdr pane. Nothing was pressed.",
    }),
    completions: async () => ({
      ok: true,
      projectRoot: maestroRoot,
      completions: { slash: [], agents: [], files: [], filesTruncated: false },
    }),
  },
};
