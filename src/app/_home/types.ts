import type { Answer } from "@/lib/answer/contract";
import type { Project } from "@/lib/projects/types";
import type { ArticleSummary } from "@/lib/writing/types";
import type { Weather } from "./weather";

export type { TopicId, Question } from "@/lib/answer/contract";
export type PublicCatalog = {
  projects: readonly Project[];
  articles: readonly ArticleSummary[];
};
type Exchange = {
  id: string;
  question: string;
  text?: string;
  complete: boolean;
  error?: string;
};
export type SkillMessage = Exchange & {
  skill: "weather";
  forecast?: Weather;
  after: number;
  answer?: never;
};
export type Message =
  (Exchange & { skill?: never; answer?: Answer }) | SkillMessage;
export type ResolvedContent =
  | { type: "project"; item: Project }
  | { type: "article"; item: ArticleSummary };
