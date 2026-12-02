import { cn } from "@vitavision/ui";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";

/**
 * Markdown from the data repo (roadmaps, goals). The agents write some of it, so the HTML is
 * sanitised before it reaches the page.
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true })), [text]);
  return (
    <div
      className={cn(
        "max-w-none text-sm leading-relaxed text-fg",
        "[&_h1]:mb-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:font-medium",
        "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5",
        "[&_a]:text-signal [&_a]:underline-offset-2 hover:[&_a]:underline [&_code]:font-mono [&_code]:text-[0.85em]",
        "[&_table]:my-3 [&_table]:w-full [&_td]:border-t [&_td]:border-line [&_td]:py-1.5 [&_td]:pr-3 [&_th]:pr-3 [&_th]:text-left [&_th]:font-medium",
        "[&_input[type=checkbox]]:mr-1.5 [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-fg-muted",
        className,
      )}
      // Sanitised above.
      // oxlint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
