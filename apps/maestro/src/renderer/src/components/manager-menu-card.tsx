// `269`: the card a blocked manager's recognised menu gets on the manager page. An approval question shows
// Approve / Reject, the task's latest review file and "Open review file"; a tool permission prompt shows
// Allow once / Deny for the tool. A button sends the screen the card was drawn from; main re-reads the screen and
// refuses, pressing nothing, when it changed. Every outcome reloads the page; nothing is retried. The app writes
// no approval record: the pick is a real menu pick, recorded by the existing hook.

import { useState } from "react";
import { CheckIcon, FileTextIcon, ShieldCheckIcon, XIcon } from "@phosphor-icons/react";
import Button from "@repo/ui/button";
import { callMain } from "../utils/call-main";
import {
  MENU_BUTTON_LABELS,
  answerOutcome,
  canAnswerMenu,
  menuCard,
  menuHeading,
  openReviewOutcome,
} from "../utils/manager-page";
import type { ManagerMenuButton, ManagerPage } from "../../../shared/ipc";

const POSITIVE: ReadonlySet<ManagerMenuButton> = new Set(["approve", "allow"]);

export default function ManagerMenuCard({
  page,
  onAnswered,
}: {
  page: ManagerPage;
  /** Called after every answer, pressed or refused, with the line to show; the parent reloads the page. */
  onAnswered: (notice: { pressed: boolean; message: string }) => void;
}) {
  const [sending, setSending] = useState<ManagerMenuButton | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const card = menuCard(page);
  if (!card) return null;
  const { menu, screen } = card;

  const press = async (button: ManagerMenuButton): Promise<void> => {
    if (!canAnswerMenu(page, sending !== null)) return;
    setSending(button);
    const res = await callMain(() => window.maestro.managers.answer(page.key, button, screen));
    setSending(null);
    onAnswered(answerOutcome(res.ok ? res.value : res));
  };

  const openReview = async (): Promise<void> => {
    setReviewError(null);
    const res = await callMain(() => window.maestro.managers.openReview(page.key));
    setReviewError(openReviewOutcome(res.ok ? res.value : res));
  };

  return (
    <section
      data-testid="manager-menu"
      data-kind={menu.kind}
      className="flex flex-col gap-2 rounded-lg border border-maestro-primary bg-maestro-elevated px-3 py-2"
    >
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-maestro">
        <ShieldCheckIcon size={14} aria-hidden />
        {menuHeading(menu)}
      </span>
      {menu.kind === "approval" ? (
        <>
          {menu.question ? (
            <p className="m-0 max-h-32 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-maestro">
              {menu.question}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {menu.reviewFile ? (
              <>
                <code
                  data-testid="manager-menu-review-file"
                  className="min-w-0 truncate font-mono text-[11px] text-maestro-muted"
                  title={menu.reviewFile}
                >
                  {menu.reviewFile}
                </code>
                <Button variant="ghost" icon={<FileTextIcon size={14} aria-hidden />} onClick={() => void openReview()}>
                  Open review file
                </Button>
              </>
            ) : (
              <span data-testid="manager-menu-no-review" className="text-xs text-maestro-muted">
                No review file was found for task {menu.task}.
              </span>
            )}
          </div>
          {reviewError ? (
            <p data-testid="manager-menu-review-error" role="status" className="m-0 text-xs text-maestro-danger">
              {reviewError}
            </p>
          ) : null}
        </>
      ) : null}
      <div className="flex items-center gap-2">
        {menu.buttons.map((button) => (
          <Button
            key={button}
            variant={POSITIVE.has(button) ? "primary" : "secondary"}
            icon={POSITIVE.has(button) ? <CheckIcon size={14} aria-hidden /> : <XIcon size={14} aria-hidden />}
            loading={sending === button}
            disabled={!canAnswerMenu(page, sending !== null)}
            onClick={() => void press(button)}
          >
            {MENU_BUTTON_LABELS[button]}
          </Button>
        ))}
      </div>
    </section>
  );
}
