import { z } from "zod";
import type { UIMessage } from "ai";
import {
  MAX_ANSWER_LENGTH,
  MAX_QUESTION_LENGTH,
  referenceKey,
  type AnswerData,
  type Question,
} from "./contract";

export {
  MAX_ANSWER_LENGTH,
  MAX_BODY_BYTES,
  MAX_QUESTION_LENGTH,
  QUESTION_LENGTH_ERROR,
  answerErrors,
  normalizeQuestion,
  questionTextOf,
  referenceKey,
  topicQuestions,
  type Answer,
  type AnswerData,
  type AnswerRequest,
  type ContentReference,
  type Question,
  type TopicId,
} from "./contract";

export const topicSchema = z.enum(["projects", "notes", "thoughts", "about"]);
const questionText = z.string().trim().min(1).max(MAX_QUESTION_LENGTH);
export const questionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("topic"), topic: topicSchema }),
  z.strictObject({ type: z.literal("text"), text: questionText }),
]);

export const referenceSchema = z.strictObject({
  type: z.enum(["project", "article"]),
  id: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});
const referencesSchema = z
  .array(referenceSchema)
  .max(5)
  .refine(
    (refs) => new Set(refs.map(referenceKey)).size === refs.length,
    "Duplicate references",
  );
export const answerSchema = z
  .strictObject({
    kind: z.enum(["answer", "unmatched"]),
    text: z.string().trim().min(1).max(MAX_ANSWER_LENGTH),
    references: referencesSchema,
  })
  .refine(
    (answer) => answer.kind !== "unmatched" || answer.references.length === 0,
    "Unmatched answers cannot have references",
  );
export const answerRequestSchema = z
  .strictObject({
    question: questionSchema,
    previous: z
      .strictObject({
        question: questionText,
        text: z.string().trim().min(1).max(MAX_ANSWER_LENGTH),
      })
      .optional(),
    lastShownReferences: referencesSchema,
  })
  .refine(
    ({ question, previous, lastShownReferences }) =>
      question.type === "text" ||
      (!previous && lastShownReferences.length === 0),
    "Topic requests cannot include history",
  );
export const answerDataSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("streaming"),
    text: z.string().max(MAX_ANSWER_LENGTH),
  }),
  z.strictObject({ status: z.literal("complete"), answer: answerSchema }),
]);
export type AnswerMessage = UIMessage<
  {
    question: Question;
    outcome?: "success" | "failed";
    error?: string;
  },
  { answer: AnswerData }
>;
