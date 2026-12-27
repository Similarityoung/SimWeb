import { useCallback, useEffect, useRef, useState } from "react";
import type { Skill } from "./commands";
import type { Message, SkillMessage } from "./types";

// AI exchanges are append-only until clear. Anchor each skill to the AI count at submission.
function interleave(
  answers: readonly Message[],
  skills: readonly SkillMessage[],
) {
  if (!skills.length) return answers;
  return [
    ...skills.flatMap((row, i) => [
      ...answers.slice(skills[i - 1]?.after ?? 0, row.after),
      row,
    ]),
    ...answers.slice(skills.at(-1)?.after),
  ];
}

export function useSkills(answers: readonly Message[], busy: boolean) {
  const [rows, setRows] = useState<readonly SkillMessage[]>([]);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run(skill: Skill) {
    if (busy || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const row: SkillMessage = {
      id: crypto.randomUUID(),
      question: `/${skill.name}`,
      skill: skill.name,
      after: answers.length,
      complete: false,
    };
    setRows((previous) => [...previous, row]);
    const result = await skill.run(controller.signal);
    if (controller.signal.aborted) return;
    active.current = null;
    setRows((previous) =>
      previous.map((entry) =>
        entry.id === row.id
          ? { ...row, ...result, complete: !!result.text }
          : entry,
      ),
    );
  }

  const clear = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setRows([]);
  }, []);
  const last = rows.at(-1);
  return {
    messages: interleave(answers, rows),
    pending: !!last && !last.complete && !last.error,
    run,
    clear,
  };
}
