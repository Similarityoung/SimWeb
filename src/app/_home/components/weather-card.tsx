import { MapPin, SquareTerminal } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { SkillMessage } from "../types";
import type { Weather } from "../weather";

export function WeatherExchange({ message }: { message: SkillMessage }) {
  return (
    <>
      <h2 className="mb-3 flex items-center gap-2 font-mono text-code text-muted-foreground">
        <SquareTerminal className="size-4" aria-hidden />
        Skill{" "}
        <code className="text-foreground" translate="no">
          {message.question}
        </code>
      </h2>
      {message.forecast && <WeatherCard forecast={message.forecast} />}
    </>
  );
}

function WeatherCard({ forecast }: { forecast: Weather }) {
  const { place, temperatureC, condition } = forecast;
  return (
    <Card
      aria-label={`Current weather near ${place}`}
      className="w-full max-w-sm gap-3 pt-4 pb-0"
    >
      <h3 className="flex items-start gap-2 px-4 text-card-title font-medium tracking-tight">
        <MapPin
          className="mt-1 size-4 shrink-0 text-accent"
          strokeWidth={1.75}
          aria-hidden
        />
        <span className="min-w-0">
          Near <bdi>{place}</bdi>
        </span>
      </h3>
      <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pb-1">
        <div>
          <dt className="sr-only">Temperature</dt>
          <dd className="text-title font-semibold tracking-tight whitespace-nowrap tabular-nums">
            {temperatureC} °C
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="sr-only">Conditions</dt>
          <dd className="text-body text-foreground-soft">{condition}</dd>
        </div>
      </dl>
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-b-xl bg-muted/60 px-4 py-2 text-footnote text-muted-foreground">
        <span>Approximate IP location</span>
        <span className="flex items-center gap-1.5">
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
        </span>
      </footer>
    </Card>
  );
}
