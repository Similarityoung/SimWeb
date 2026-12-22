"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { createTurnstileChallenge } from "./turnstile";

export function useTurnstile() {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const [challenge] = useState(() => createTurnstileChallenge(sitekey));
  const [requested, setRequested] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => () => challenge.dispose(), [challenge]);

  useEffect(() => {
    if (requested && window.turnstile && container.current) {
      challenge.mount(window.turnstile, container.current);
    }
  }, [challenge, requested]);

  const getToken = useCallback(
    (signal?: AbortSignal | null) => {
      if (sitekey) setRequested(true);
      return challenge.getToken(signal);
    },
    [challenge, sitekey],
  );

  return {
    getToken,
    widget:
      sitekey && requested ? (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
            onReady={() => {
              if (window.turnstile && container.current)
                challenge.mount(window.turnstile, container.current);
            }}
            onError={() => challenge.fail()}
          />
          <div
            ref={container}
            role="region"
            className="fixed right-4 bottom-4 z-50 w-[min(320px,calc(100vw-2rem))]"
            aria-label="Security verification"
          />
        </>
      ) : null,
  };
}
