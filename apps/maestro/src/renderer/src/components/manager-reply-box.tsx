// `268`: the manager page's reply box. The text goes to the manager's herdr pane verbatim, only while the
// manager waits; while it is working, blocked or not live the box is disabled with main's reason, and a send
// main refuses (the state changed since the page loaded) keeps the draft and shows why. Nothing is typed then.

import { useState } from "react";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { Textarea } from "@repo/ui/field";
import { callMain } from "../utils/call-main";
import { canSendReply, replyOutcome } from "../utils/manager-page";
import type { ManagerPage } from "../../../shared/ipc";

export default function ManagerReplyBox({ page, onSent }: { page: ManagerPage; onSent: () => void }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const send = async (): Promise<void> => {
    if (!canSendReply(page, text, sending)) return;
    setSending(true);
    setRefusal(null);
    const res = await callMain(() => window.maestro.managers.reply(page.key, text));
    const outcome = replyOutcome(res.ok ? res.value : res);
    setSending(false);
    if (outcome.sent) {
      setText("");
      onSent();
    } else {
      setRefusal(outcome.message);
    }
  };

  const reason = refusal ?? (page.canReply ? null : page.replyBlockedReason);

  return (
    <form
      data-testid="manager-reply"
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Textarea
        data-testid="manager-reply-text"
        aria-label={`Reply to the manager of ${page.slug}`}
        rows={3}
        value={text}
        onChange={(v) => {
          setText(v);
          if (refusal) setRefusal(null);
        }}
        disabled={!page.canReply || sending}
        placeholder={
          page.canReply ? "Reply to the manager (Ctrl+Enter to send)" : "The manager can't take a reply right now"
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void send();
          }
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <p
          data-testid="manager-reply-reason"
          role={reason ? "status" : undefined}
          className="m-0 min-h-[1em] text-xs text-maestro-muted"
        >
          {reason}
        </p>
        <Button
          type="submit"
          variant="primary"
          icon={<PaperPlaneRightIcon size={14} aria-hidden />}
          loading={sending}
          disabled={!canSendReply(page, text, sending)}
        >
          Send
        </Button>
      </div>
    </form>
  );
}
