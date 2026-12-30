// `443`: the Chat / Log switch of a chat view (each tab of the manager page, an "Other sessions" page). Each tab keeps
// its own choice while the page is open; a tab never chosen shows its chat.

export type ChatView = "chat" | "log";

export const CHAT_VIEWS: readonly ChatView[] = ["chat", "log"];

export const CHAT_VIEW_LABEL: Record<ChatView, string> = { chat: "Chat", log: "Log" };

/** A tab's key in the choices: a worker's name, or (`null`, the manager's tab) a key no worker name can be. */
function tabKey(tab: string | null): string {
  return tab ?? "#manager";
}

/** The view a tab shows: its own choice, else the chat. `null` is the manager page's own tab. */
export function viewForTab(views: Readonly<Record<string, ChatView>>, tab: string | null): ChatView {
  return views[tabKey(tab)] ?? "chat";
}

/** The choices after `tab` switched to `view`; the same object when nothing changed. */
export function withTabView(
  views: Readonly<Record<string, ChatView>>,
  tab: string | null,
  view: ChatView
): Readonly<Record<string, ChatView>> {
  return viewForTab(views, tab) === view ? views : { ...views, [tabKey(tab)]: view };
}

/** Left/Right/Home/End on the switch: the view to move to, or undefined for any other key. */
export function chatViewForKey(key: string): ChatView | undefined {
  if (key === "ArrowLeft" || key === "Home") return "chat";
  if (key === "ArrowRight" || key === "End") return "log";
  return undefined;
}
