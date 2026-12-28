// A manager's text on its page (`/manager/$key`), rendered as markdown: the conversation bubbles and the pinned
// question. Memoised, because the page re-reads the whole conversation on every herdr event.
//
// Managers write for a terminal, so a single newline in a paragraph stays a line break. Only web and mail links are
// links: they open in the browser through main's window-open handler. Any other target (a repository path) is shown
// as text, because following it would navigate the app window itself. An image shows its alt text (the CSP blocks it).
//
// A code block has a copy button. The `[maestro-question]` marker is hidden here only: the page's data keeps it, because
// the badge and the answer options are read from it.

import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import CopyableText from "@repo/ui/copyable-text";
import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

/** The part of a markdown syntax node that `nodeText` reads. */
type TextNode = { value?: string; children?: TextNode[] };

const nodeText = (node: TextNode): string => node.value ?? (node.children ?? []).map(nodeText).join("");

/** `text` without a question marker that opens a line. One quoted inside a code block or mid-sentence stays. */
function withoutQuestionMarker(text: string): string {
  let inFence = false;
  return text
    .split("\n")
    .flatMap((line) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      if (inFence || !/^\s*\[maestro-question\]/.test(line)) return [line];
      const rest = line.replace(/^\s*\[maestro-question\]\s*/, "");
      return rest === "" ? [] : [rest];
    })
    .join("\n");
}

const COMPONENTS: Components = {
  // The final newline is dropped, so a command pasted in a terminal does not run by itself.
  pre: ({ node, children }) => (
    <div className="relative my-2">
      <pre>{children}</pre>
      <CopyableText
        text={node ? nodeText(node).replace(/\n$/, "") : ""}
        previewText="Copy code"
        className="absolute right-1.5 top-1.5 inline-flex rounded-md border border-maestro bg-maestro-elevated p-1 text-maestro-muted transition-colors hover:text-maestro data-[copied]:text-maestro-success"
      >
        {(copied) => (copied ? <CheckIcon size={13} aria-hidden /> : <CopyIcon size={13} aria-hidden />)}
      </CopyableText>
    </div>
  ),
  a: ({ href, children }) =>
    href && /^(https?:|mailto:)/i.test(href) ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => <span>{alt}</span>,
};

// Important (`!`) because the shared `.prose` rules are unlayered and would win over plain utilities.
const PROSE = [
  "prose prose-neutral max-w-none break-words text-[13px]! leading-relaxed! [--tw-prose-body:var(--text)]!",
  "prose-headings:mt-3! prose-headings:mb-1! prose-headings:text-[14px]!",
  "prose-p:my-2! prose-p:whitespace-pre-line prose-p:text-maestro!",
  "prose-ul:my-2! prose-ol:my-2! prose-li:my-0.5!",
  "prose-pre:my-0! prose-pre:p-3! prose-pre:pr-10! prose-table:my-2! prose-table:text-[12px]!",
  "prose-code:before:content-none! prose-code:after:content-none!",
  "[&>:first-child]:mt-0! [&>:last-child]:mb-0!",
].join(" ");

function ManagerMarkdown({ text }: { text: string }) {
  return (
    <div data-testid="manager-markdown" className={PROSE}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>
        {withoutQuestionMarker(text)}
      </ReactMarkdown>
    </div>
  );
}

export default memo(ManagerMarkdown);
