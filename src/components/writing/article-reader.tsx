import "server-only";
import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import { PeleError, render } from "pele";
import { directoryHref } from "@/lib/writing/directory";
import { rehypeArticleSemantics } from "@/lib/writing/rehype-article-semantics";
import { remarkStripDuplicateTitle } from "@/lib/writing/strip-duplicate-title";
import { remarkWikiLinks } from "@/lib/writing/wiki-links";
import type { ArticlePage } from "@/lib/writing/types";
import { BackLink } from "@/components/ui/back-link";
import styles from "./article-reader.module.css";

export function ArticleReader({
  article,
  backLink,
}: {
  article: ArticlePage;
  backLink: ReactNode;
}) {
  const showTaxonomy = article.kind === "notes";
  return (
    <article
      className={`${styles.article} mx-auto max-w-3xl px-6 pt-6 pb-24`}
      lang="zh-CN"
    >
      {backLink}
      <ViewTransition
        name={`article-${article.id}`}
        share="article-opening"
        enter="article-enter"
        default="none"
      >
        <header className="mt-5 mb-12 border-b pb-9">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <time
              dateTime={article.date}
              className="font-mono text-caption tabular-nums text-muted-foreground"
            >
              {article.date.slice(0, 10)}
            </time>
            {showTaxonomy && article.categories.length > 0 && (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  /
                </span>
                <ul
                  aria-label="Categories"
                  className="flex flex-wrap items-center gap-x-2 gap-y-1"
                >
                  {article.categories.map((category) => (
                    <li key={category}>
                      <Link
                        href={directoryHref("notes", {
                          q: "",
                          category,
                          page: 1,
                        })}
                        lang="en"
                        className="inline-flex min-h-6 items-center rounded-sm font-mono text-caption text-foreground-soft underline decoration-border-strong underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
                      >
                        {category}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <h1
            tabIndex={-1}
            data-article-heading
            className="mt-4 text-[30px] leading-9 font-semibold tracking-tight sm:text-4xl sm:leading-10"
          >
            {article.title}
          </h1>
          <p className="mt-5 text-prose text-muted-foreground">
            {article.summary}
          </p>
          {showTaxonomy && article.tags.length > 0 && (
            <ul
              aria-label="Tags"
              className="mt-5 flex flex-wrap items-center gap-2"
            >
              {article.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    href={directoryHref("notes", { q: "", tag, page: 1 })}
                    className="inline-flex min-h-6 items-center rounded-sm bg-muted px-2 py-1 font-mono text-caption text-muted-foreground transition-colors hover:text-accent"
                  >
                    {tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </header>
      </ViewTransition>
      <div className="prose prose-neutral max-w-none text-foreground dark:prose-invert prose-headings:scroll-mt-8 prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-foreground prose-a:text-accent prose-a:decoration-border hover:prose-a:decoration-accent prose-blockquote:border-accent/40 prose-blockquote:font-normal prose-blockquote:text-muted-foreground prose-strong:text-foreground prose-code:rounded-sm prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:font-mono prose-code:font-normal prose-code:text-code prose-code:text-foreground prose-code:before:content-none prose-code:after:content-none prose-pre:rounded-xl prose-pre:border prose-pre:bg-muted/60 prose-pre:text-foreground prose-pre:text-code prose-pre:shadow-none prose-pre:[&_code]:bg-transparent prose-pre:[&_code]:p-0 prose-th:text-foreground prose-img:rounded-xl">
        <Markdown
          remarkPlugins={[
            remarkGfm,
            [remarkStripDuplicateTitle, article.title],
            [remarkWikiLinks, article.wikiLinkTargets],
          ]}
          rehypePlugins={[
            rehypeArticleSemantics,
            [rehypeHighlight, { ignoreMissing: true, plainText: ["mermaid"] }],
            rehypeSlug,
          ]}
          components={{
            pre: ({ children, node, ...props }) => {
              const code = node?.children[0];
              const source =
                code?.type === "element" ? code.children[0] : undefined;
              if (
                code?.type !== "element" ||
                !Array.isArray(code.properties.className) ||
                !code.properties.className.includes("language-mermaid") ||
                source?.type !== "text"
              )
                return (
                  <pre {...props} tabIndex={0}>
                    {children}
                  </pre>
                );

              try {
                const { svg } = render(source.value, {
                  idPrefix: `${article.id}-mermaid-${node?.position?.start.offset}`,
                  links: false,
                  images: false,
                  responsive: false,
                });
                return (
                  <div
                    className={styles.mermaid}
                    tabIndex={0}
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                );
              } catch (error) {
                if (!(error instanceof PeleError)) throw error;
                return (
                  <pre role="alert">
                    <code>Mermaid 图表渲染失败：{error.message}</code>
                  </pre>
                );
              }
            },
            img: ({ node, ...props }) => {
              void node;
              return (
                // eslint-disable-next-line @next/next/no-img-element -- Remote Markdown images retain their natural size.
                <img
                  {...props}
                  alt={props.alt}
                  loading="lazy"
                  decoding="async"
                />
              );
            },
            h1: ({ children, node, ...props }) => {
              void node;
              return <h2 {...props}>{children}</h2>;
            },
            table: ({ children, node, ...props }) => {
              void node;
              return (
                <div className="overflow-x-auto" tabIndex={0}>
                  <table {...props}>{children}</table>
                </div>
              );
            },
            a: ({ href, children, node, ...props }) => {
              void node;
              return href?.startsWith("/") ? (
                <Link href={href} {...props}>
                  {children}
                </Link>
              ) : (
                <a
                  href={href}
                  {...props}
                  {...(href?.startsWith("http")
                    ? { target: "_blank", rel: "noreferrer" }
                    : {})}
                >
                  {children}
                </a>
              );
            },
          }}
        >
          {article.body}
        </Markdown>
      </div>
      <footer className="mt-16 border-t pt-6">
        <BackLink href={`/${article.kind}`} label={`All ${article.kind}`} />
      </footer>
    </article>
  );
}
