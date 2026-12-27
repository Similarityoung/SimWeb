import type { WeatherScene } from "../weather";

type DotGrid = readonly string[];

// 11x11 hero dot-matrix emblems: "." dim background dot, "o" foreground, "x" accent.
const HERO_PATTERNS: Record<
  WeatherScene | "clear-night" | "partly-cloudy-night" | "error",
  DotGrid
> = {
  clear: [
    ".....x.....",
    "..x..x..x..",
    "...x...x...",
    "....xxx....",
    ".x.xxxxx.x.",
    "xx.xxxxx.xx",
    ".x.xxxxx.x.",
    "....xxx....",
    "...x...x...",
    "..x..x..x..",
    ".....x.....",
  ],
  "clear-night": [
    ".....oo....",
    "...oooo....",
    "..oooo.....",
    ".oooo...x..",
    ".ooo.......",
    ".ooo....x..",
    ".oooo......",
    "..oooo..o..",
    "...oooooo..",
    ".....ooo...",
    "...........",
  ],
  "partly-cloudy": [
    ".......x...",
    ".....x.x.x.",
    "......xxx..",
    "....oooxxx.",
    "...ooooox..",
    "..oooooo...",
    ".oooooooo..",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "...........",
  ],
  "partly-cloudy-night": [
    "......oo...",
    ".....ooo.x.",
    "....ooo....",
    "....oooo...",
    "...ooooo...",
    "..oooooo...",
    ".oooooooo..",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "...........",
  ],
  cloudy: [
    "...........",
    "....ooo....",
    "...ooooo...",
    "..ooooooo..",
    ".oooooooo..",
    "oooooooooo.",
    "oooooooooo.",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "...........",
  ],
  fog: [
    "...........",
    "...ooooo...",
    "..ooooooo..",
    ".ooooooooo.",
    "...........",
    ".ooooooooo.",
    "...........",
    "..ooooooo..",
    "...........",
    "...ooooo...",
    "...........",
  ],
  drizzle: [
    "....ooo....",
    "...ooooo...",
    "..ooooooo..",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "...x...x...",
    "..x...x....",
    ".....x...x.",
    "....x...x..",
    "...........",
  ],
  rain: [
    "....ooo....",
    "...ooooo...",
    "..ooooooo..",
    ".ooooooooo.",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "..x..x..x..",
    ".x..x..x...",
    "....x..x...",
    "...x.......",
  ],
  snow: [
    "....ooo....",
    "...ooooo...",
    "..ooooooo..",
    ".ooooooooo.",
    "..ooooooo..",
    "...........",
    "..x..o..x..",
    "....x..o...",
    "..o..x..o..",
    ".....o.....",
    "...........",
  ],
  storm: [
    "....ooo....",
    "...ooooo...",
    "..ooooooo..",
    ".ooooooooo.",
    "..ooooooo..",
    ".....xx....",
    "....xx.....",
    "...xxxx....",
    ".....xx....",
    "....xx.....",
    "...x.......",
  ],
  error: [
    "...........",
    "..x.....x..",
    "...x...x...",
    "....x.x....",
    ".....x.....",
    "....x.x....",
    "...x...x...",
    "..x.....x..",
    "...........",
    "...........",
    "...........",
  ],
};

function heroKey(scene: WeatherScene, isDay: boolean) {
  if (!isDay && scene === "clear") return "clear-night";
  if (!isDay && scene === "partly-cloudy") return "partly-cloudy-night";
  return scene;
}

export function WeatherDotMatrix({
  scene,
  isDay = true,
  className,
}: {
  scene: WeatherScene | "error";
  isDay?: boolean;
  className?: string;
}) {
  const grid =
    scene === "error"
      ? HERO_PATTERNS.error
      : HERO_PATTERNS[heroKey(scene, isDay)];
  return (
    <svg viewBox="0 0 110 110" fill="none" aria-hidden className={className}>
      {grid.map((row, r) =>
        [...row].map((ch, c) => {
          if (ch === ".") return null;
          return (
            <circle
              key={`${r}-${c}`}
              cx={5 + c * 10}
              cy={5 + r * 10}
              r={3.2}
              fill={ch === "x" ? "var(--accent)" : "var(--foreground)"}
            />
          );
        }),
      )}
    </svg>
  );
}
