import Markdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { ExternalLink } from "./external-link"

// Every link of a description leads out of the app.
const COMPONENTS: Components = {
  a: ({ href, children }) =>
    href === undefined ? (
      <span>{children}</span>
    ) : (
      <ExternalLink href={href}>{children}</ExternalLink>
    ),
}

const REMARK_PLUGINS = [remarkGfm]

/**
 * Markdown as GitHub writes it (tables, task lists, strikethrough,
 * autolinks), with any raw HTML in it left out: a description is written
 * by anyone who can open a pull request. react-markdown also drops
 * `javascript:` and other unsafe URLs.
 */
export function MarkdownText({ markdown }: { readonly markdown: string }) {
  return (
    <div className="flex flex-col gap-3 text-sm leading-6 break-words [&_.contains-task-list]:list-none [&_.task-list-item]:ml-0 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_hr]:border-border [&_img]:max-w-full [&_li]:ml-5 [&_ol]:list-decimal [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:w-fit [&_table]:border-collapse [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc">
      <Markdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS} skipHtml>
        {markdown}
      </Markdown>
    </div>
  )
}
