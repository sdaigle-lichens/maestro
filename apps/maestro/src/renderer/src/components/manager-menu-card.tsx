// `269`: the card a blocked manager's recognised menu gets on the manager page. An approval question shows
// Approve / Reject, the task's latest review file and "Open review file"; a tool permission prompt shows
// Allow once / Deny for the tool. A button sends the screen the card was drawn from; main re-reads the screen and
// refuses, pressing nothing, when it changed. Every outcome reloads the page; nothing is retried. The app writes
// no approval record: the pick is a real menu pick, recorded by the existing hook. `459`: drawn by the prompt card the
// three chat pages share (`prompt-card.tsx`); its buttons and what they press are unchanged.

import { useState } from "react";
import { FileTextIcon } from "@phosphor-icons/react";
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
import { PromptCard } from "./prompt-card";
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
    <PromptCard
      testId="manager-menu"
      kind={menu.kind}
      heading={menuHeading(menu)}
      text={menu.kind === "approval" ? menu.question : null}
      buttons={menu.buttons.map((id) => ({ id, label: MENU_BUTTON_LABELS[id], positive: POSITIVE.has(id) }))}
      sending={sending}
      disabled={!canAnswerMenu(page, sending !== null)}
      onPress={(button) => void press(button)}
    >
      {menu.kind === "approval" ? (
        <>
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
    </PromptCard>
  );
}
