import { Feather, Folder, NotebookPen, UserRound } from "lucide-react";
import { topicQuestions, type TopicId } from "@/lib/answer/contract";

const topicIcons = {
  projects: Folder,
  notes: NotebookPen,
  thoughts: Feather,
  about: UserRound,
} as const;

export const topics = (
  [
    { id: "projects", label: "Projects", description: "Things I build." },
    { id: "notes", label: "Notes", description: "Things I learn." },
    { id: "thoughts", label: "Thoughts", description: "Things I notice." },
    { id: "about", label: "About Me", description: "A little context." },
  ] satisfies { id: TopicId; label: string; description: string }[]
).map((topic) => ({
  ...topic,
  icon: topicIcons[topic.id],
  question: topicQuestions[topic.id],
}));

export const topicById = Object.fromEntries(
  topics.map((topic) => [topic.id, topic]),
) as Record<TopicId, (typeof topics)[number]>;
