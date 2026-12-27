// A manager's text on its page (`/manager/$key`), rendered as markdown: the conversation bubbles and the pinned
// question. Memoised, because the page re-reads the whole conversation on every herdr event.
//
// Managers write for a terminal, so a single newline in a paragraph stays a line break. Only web and mail links are
// links: they open in the browser through main's window-open handler. Any other target (a repository path) is shown
// as text, because following it would navigate the app window itself. An image shows its alt text (the CSP blocks it).

import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

const COMPONENTS: Components = {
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
  "prose-pre:my-2! prose-pre:p-3! prose-table:my-2! prose-table:text-[12px]!",
  "prose-code:before:content-none! prose-code:after:content-none!",
  "[&>:first-child]:mt-0! [&>:last-child]:mb-0!",
].join(" ");

function ManagerMarkdown({ text }: { text: string }) {
  return (
    <div data-testid="manager-markdown" className={PROSE}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

export default memo(ManagerMarkdown);
