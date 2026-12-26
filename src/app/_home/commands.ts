import { MAX_QUESTION_LENGTH } from "@/lib/answer/contract";

import { currentWeather } from "./weather";

const commands = [
  {
    name: "weather",
    description: "Current weather near you (approximate IP location)",
    run: currentWeather,
  },
] as const;

export type Skill = (typeof commands)[number];

export function parseCommand(value: string) {
  const match = /^(\s*\/)([\p{L}\p{N}_-]*)(?=\s|$)/u.exec(value);
  if (!match) return;
  return {
    start: match[1].length,
    end: match[0].length,
    command: commands.find(({ name }) => name === match[2]),
    args: value.slice(match[0].length).trim(),
  };
}

export function commandOptions(value: string, start: number, end: number) {
  const token = parseCommand(value);
  if (!token || start !== end || start < token.start || start > token.end)
    return [];
  const prefix = value.slice(token.start, start);
  return commands.flatMap((command) => {
    if (!command.name.startsWith(prefix)) return [];
    const completed =
      value.slice(0, token.start) + command.name + value.slice(token.end);
    if (completed.length > MAX_QUESTION_LENGTH || completed === value)
      return [];
    return [
      {
        ...command,
        value: completed,
        caret: token.start + command.name.length,
      },
    ];
  });
}
