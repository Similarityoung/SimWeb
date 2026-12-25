import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { ArticleSummary } from "@/lib/writing/types";
import {
  articleHref,
  type ReadingOrigin,
} from "@/lib/writing/reading-location";
import { cn } from "@/lib/utils";
import { ArticleTransition } from "./article-transition";

export function ArticleCard({
  article,
  origin,
  layout = "compact",
}: {
  article: ArticleSummary;
  origin?: ReadingOrigin;
  layout?: "compact" | "directory";
}) {
  const Heading = layout === "directory" ? "h2" : "h3";
  const categories = [...new Set(article.categories)];
  const tags = [...new Set(article.tags)];
  const compactMeta = tags.length > 0 ? tags : categories;
  const dateLabel = new Date(article.date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const date = (
    <time
      dateTime={article.date}
      lang="en"
      className={cn(
        "shrink-0 whitespace-nowrap font-mono text-caption tabular-nums text-muted-foreground",
        layout === "directory" && "ml-auto",
      )}
    >
      {dateLabel}
    </time>
  );
  return (
    <ArticleTransition articleId={article.id}>
      <Card
        className={cn(
          "group card-lift relative h-full p-5 hover:border-foreground/30 hover:bg-muted/50",
          layout === "directory" ? "gap-0 sm:px-6" : "gap-4",
        )}
      >
        {layout === "compact" && (
          <div className="flex items-center justify-between gap-4 text-muted-foreground">
            {date}
            <ArrowUpRight
              className="size-4 transition-colors group-hover:text-accent group-has-[:focus-visible]:text-accent"
              strokeWidth={1.5}
              aria-hidden
            />
          </div>
        )}
        <Heading
          lang="zh-CN"
          className="text-card-title font-medium tracking-tight"
        >
          <Link
            href={articleHref(article, origin)}
            data-card-link
            data-focus-ring="none"
            className="transition-colors group-hover:text-accent focus-visible:text-accent after:absolute after:inset-0 after:rounded-xl"
          >
            {article.title}
          </Link>
        </Heading>
        <p
          className={cn(
            "text-body text-muted-foreground",
            layout === "directory" && "mt-1.5 line-clamp-2",
          )}
          lang="zh-CN"
        >
          {article.summary}
        </p>
        {layout === "directory" ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-caption text-muted-foreground">
            {(categories.length > 0 || tags.length > 0) && (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {categories.length > 0 && (
                  <span
                    className="font-mono text-foreground-soft break-words"
                    lang="en"
                  >
                    {categories.join(" / ")}
                  </span>
                )}
                {categories.length > 0 && tags.length > 0 && (
                  <span aria-hidden="true" className="text-border-strong">
                    ·
                  </span>
                )}
                {tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    lang="zh-CN"
                    className="rounded-sm bg-muted px-1.5 py-0.5 font-mono"
                  >
                    {tag}
                  </span>
                ))}
                {tags.length > 3 && (
                  <span className="font-mono">+{tags.length - 3}</span>
                )}
              </div>
            )}
            {date}
          </div>
        ) : compactMeta.length > 0 ? (
          <p className="mt-auto font-mono text-caption text-muted-foreground">
            {compactMeta.slice(0, 3).join(" / ")}
            {compactMeta.length > 3 && ` +${compactMeta.length - 3}`}
          </p>
        ) : null}
      </Card>
    </ArticleTransition>
  );
}
