"use client";

import { ViewTransition, useState, type ReactNode } from "react";

export function ArticleTransition({
  articleId,
  children,
}: {
  articleId: string;
  children: ReactNode;
}) {
  const [opening, setOpening] = useState(false);

  return (
    <div
      className="h-full"
      onClickCapture={(event) => {
        if (
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.target instanceof Element &&
          event.target.closest("a[href]")
        ) {
          setOpening(true);
        }
      }}
    >
      <ViewTransition
        name={opening ? `article-${articleId}` : undefined}
        share="article-opening"
        default="none"
      >
        {children}
      </ViewTransition>
    </div>
  );
}
