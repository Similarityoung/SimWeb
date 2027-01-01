export const MAX_QUESTION_LENGTH = 300;
export const MAX_ANSWER_LENGTH = 1200;
export const MAX_BODY_BYTES = 16 * 1024;
export const ACCESS_TTL_SECONDS = 6 * 60 * 60;
export const QUESTION_LENGTH_ERROR = `A question must contain between 1 and ${MAX_QUESTION_LENGTH} characters.`;

export type TopicLanguage = "zh-CN" | "en";

export const topicQuestions = {
  projects: "What have you been building?",
  notes: "What have you been learning?",
  thoughts: "What do you write about beyond code?",
  about: "Tell me a little about yourself.",
} as const;

export type TopicId = keyof typeof topicQuestions;

export const topicQuestionsByLanguage: Record<
  TopicLanguage,
  Record<TopicId, string>
> = {
  en: topicQuestions,
  "zh-CN": {
    projects: "你最近在做哪些项目？",
    notes: "你最近在学习哪些内容？",
    thoughts: "除了代码，你平时还会写些什么思考？",
    about: "介绍一下你自己吧。",
  },
};

export type Question =
  { type: "topic"; topic: TopicId } | { type: "text"; text: string };

export function questionTextOf(
  question: Question,
  language: TopicLanguage = "en",
): string {
  return question.type === "topic"
    ? topicQuestionsByLanguage[language][question.topic]
    : question.text;
}

export function normalizeQuestion(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_QUESTION_LENGTH
    ? trimmed
    : undefined;
}

export type ContentReference = {
  type: "project" | "article";
  id: string;
};

export const referenceKey = (ref: ContentReference) => `${ref.type}:${ref.id}`;

export type Answer = {
  kind: "answer" | "unmatched";
  text: string;
  references: ContentReference[];
};

export type AnswerRequest = {
  question: Question;
};

export type AnswerData =
  | { status: "streaming"; text: string }
  | { status: "complete"; answer: Answer };

export const answerErrors = {
  verification: "Could not verify this request. Please try asking again.",
  unavailable:
    "AI answers are not available right now. You can still browse the collections in the menu.",
  limited: "Too many questions for now. Please wait a little and try again.",
  budget:
    "The AI answer budget has been reached. You can still browse the collections in the menu.",
  failed: "Could not finish this answer. Please try asking again.",
  invalid: "Invalid question. Please try asking again.",
  timeout: "The answer took too long. Please try asking again.",
} as const;
