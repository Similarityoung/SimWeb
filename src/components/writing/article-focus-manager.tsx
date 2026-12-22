"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const articlePath = /^\/(?:notes|thoughts)\/[^/]+\/?$/;

export function ArticleFocusManager() {
  const pathname = usePathname();
  const previousPathname = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;
    if (
      previous === null ||
      previous === pathname ||
      !articlePath.test(pathname)
    )
      return;

    const frame = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>("[data-article-heading]")
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
