import { CloudSun } from "lucide-react";
import type { SkillMessage } from "../types";
import type { Weather } from "../weather";
import { WeatherDotMatrix } from "./weather-dot-matrix";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function weekdayLabel(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function WeatherExchange({ message }: { message: SkillMessage }) {
  return (
    <>
      <h2
        aria-label={`Skill ${message.question}`}
        className="mb-2.5 flex items-center gap-2 font-mono text-code text-muted-foreground"
      >
        <span>Skill</span>{" "}
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-2 py-0.5 font-mono text-code font-medium text-accent-ink dark:bg-accent/15">
          <CloudSun
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden
          />
          <span translate="no">
            <span className="sr-only">/</span>weather
          </span>
        </span>
      </h2>
      <div className="ml-1 border-l border-border-strong pl-3.5">
        {message.forecast ? (
          <WeatherCard forecast={message.forecast} />
        ) : message.error ? (
          <WeatherError message={message.error} />
        ) : (
          <WeatherSkeleton />
        )}
      </div>
    </>
  );
}

function WeatherCard({ forecast }: { forecast: Weather }) {
  const {
    place,
    temperatureC,
    condition,
    scene,
    isDay,
    forecast: days,
  } = forecast;
  const today = days[0];
  return (
    <article
      aria-label={`Current weather near ${place}`}
      className="w-full max-w-[400px]"
    >
      <div className="weather-matrix-surface flex flex-col overflow-hidden rounded-bubble border bg-muted/45 dark:bg-card">
        <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-5 sm:gap-4 sm:px-6 sm:pt-5 sm:pb-6">
          <div className="min-w-0 flex-1 pt-1 sm:pt-2">
            <h3 className="text-footnote leading-tight font-medium tracking-tight text-foreground-soft [overflow-wrap:anywhere] sm:text-body">
              Near <bdi>{place}</bdi>
            </h3>
            <dl className="mt-1 flex flex-col gap-1">
              <div>
                <dt className="sr-only">Temperature</dt>
                <dd className="flex items-start gap-0.5 whitespace-nowrap tabular-nums">
                  <span className="text-[34px] leading-none font-light tracking-[-0.035em] text-foreground sm:text-[46px]">
                    {temperatureC}
                  </span>
                  <span className="mt-0.5 text-[14px] leading-none font-light text-muted-foreground sm:mt-1 sm:text-[18px]">
                    {" "}
                    °C
                  </span>
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-caption font-medium tabular-nums sm:text-footnote">
                <dt className="sr-only">High and low</dt>
                <dd className="flex items-baseline gap-2.5">
                  <span>
                    <span className="text-muted-foreground">H </span>
                    <span className="text-foreground">
                      {Math.round(today.highC)}°
                    </span>
                  </span>
                  <span>
                    <span className="text-muted-foreground">L </span>
                    <span className="text-foreground">
                      {Math.round(today.lowC)}°
                    </span>
                  </span>
                </dd>
                <dt className="sr-only">Conditions</dt>
                <dd className="font-normal text-foreground-soft [overflow-wrap:anywhere]">
                  {condition}
                </dd>
              </div>
            </dl>
          </div>
          <WeatherDotMatrix
            scene={scene}
            isDay={isDay}
            className="-mt-1 -mr-1 size-[128px] shrink-0 sm:-mt-2 sm:-mr-2 sm:size-[172px]"
          />
        </div>

        <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3">
          <ul
            aria-label="5-day forecast"
            className="grid grid-cols-5 gap-1 rounded-panel bg-background/80 px-1.5 py-2.5 text-center backdrop-blur-xs sm:px-2 sm:py-3 dark:bg-muted/80"
          >
            {days.map((day) => (
              <li
                key={day.date}
                className="flex min-w-0 flex-col items-center gap-0.5"
              >
                <span className="text-[10px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
                  {weekdayLabel(day.date)}
                </span>
                <span className="mt-0.5 text-footnote leading-4 font-semibold text-foreground tabular-nums sm:text-body sm:leading-5">
                  <span className="sr-only">High </span>
                  {Math.round(day.highC)}°
                </span>
                <span className="text-caption leading-4 text-muted-foreground tabular-nums sm:text-footnote sm:leading-4">
                  <span className="sr-only">Low </span>
                  {Math.round(day.lowC)}°
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <footer className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-muted-foreground">
        <span>Approximate IP location</span>
        <span aria-hidden>·</span>
        <a
          className="inline-flex min-h-6 items-center underline underline-offset-2 hover:text-foreground"
          href="https://open-meteo.com/"
        >
          Open-Meteo
        </a>
        <span aria-hidden>·</span>
        <a
          className="inline-flex min-h-6 items-center underline underline-offset-2 hover:text-foreground"
          href="https://creativecommons.org/licenses/by/4.0/"
        >
          CC BY 4.0
        </a>
      </footer>
    </article>
  );
}

function WeatherSkeleton() {
  return (
    <div className="weather-matrix-surface w-full max-w-[400px] overflow-hidden rounded-bubble border bg-muted/45 dark:bg-card">
      <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-5 sm:gap-4 sm:px-6 sm:pt-5 sm:pb-6">
        <div className="min-w-0 flex-1 pt-1 sm:pt-2">
          <div className="skeleton-sweep h-3.5 w-16 max-w-full rounded-md bg-muted sm:w-20" />
          <div className="skeleton-sweep mt-2.5 h-9 w-20 max-w-full rounded-md bg-muted sm:h-11 sm:w-28" />
          <div className="skeleton-sweep mt-2.5 h-3 w-24 max-w-full rounded-md bg-muted sm:w-28" />
        </div>
        <div className="skeleton-sweep -mt-1 -mr-1 size-[128px] shrink-0 rounded-xl bg-muted sm:-mt-2 sm:-mr-2 sm:size-[172px]" />
      </div>
      <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3">
        <div className="flex items-center rounded-panel bg-background/75 px-3 py-3 dark:bg-muted/75">
          <p
            data-testid="waiting-indicator"
            aria-hidden
            className="flex items-center gap-2 font-mono text-code text-muted-foreground"
          >
            <span>Checking weather</span>
            <span className="waiting-dots">
              <span className="waiting-dot" />
              <span className="waiting-dot" />
              <span className="waiting-dot" />
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function WeatherError({ message }: { message: string }) {
  return (
    <div className="weather-matrix-surface flex w-full max-w-[400px] items-center gap-3.5 rounded-bubble border bg-muted/45 px-4 py-4 dark:bg-card">
      <WeatherDotMatrix scene="error" className="size-10 shrink-0" />
      <p
        role="alert"
        className="min-w-0 text-body text-foreground [overflow-wrap:anywhere]"
      >
        {message}
      </p>
    </div>
  );
}
