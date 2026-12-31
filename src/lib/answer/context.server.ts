import "server-only";
import { site } from "@/config/site";
import { projects } from "@/lib/projects/data";
import type { PublishedArticle } from "@/lib/writing/catalog";
import { getPublishedArticles } from "@/lib/writing/content.server";
import {
  questionTextOf,
  referenceKey,
  type Answer,
  type AnswerRequest,
  type ContentReference,
  type TopicId,
  type TopicLanguage,
} from "./schema";

type AnswerControl =
  | {
      mode: "text";
      topic?: never;
      language?: never;
      selectedReferences?: never;
    }
  | {
      mode: "topic";
      topic: TopicId;
      language: TopicLanguage;
      selectedReferences?: ContentReference[];
    };

const MAX_TOPIC_ARTICLES = 5;

const articleInfo = ({ article }: PublishedArticle) => ({
  id: article.id,
  title: article.title,
  kind: article.kind,
  summary: article.summary,
  categories: article.categories,
  date: article.date.slice(0, 10),
});

function groupByPrimaryCategory(
  articles: readonly PublishedArticle[],
): PublishedArticle[][] {
  const buckets = new Map<string, PublishedArticle[]>();
  for (const item of articles) {
    const key = item.article.categories[0] ?? "";
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  return [...buckets.values()];
}

function selectLatestPerCategory(
  articles: readonly PublishedArticle[],
  limit = MAX_TOPIC_ARTICLES,
): PublishedArticle[] {
  return groupByPrimaryCategory(articles)
    .map((bucket) => bucket[0])
    .slice(0, limit);
}

function selectRoundRobinByCategory(
  articles: readonly PublishedArticle[],
  limit = MAX_TOPIC_ARTICLES,
): PublishedArticle[] {
  if (articles.length <= limit) return [...articles];
  const buckets = groupByPrimaryCategory(articles);
  const selected: PublishedArticle[] = [];
  for (let round = 0; selected.length < limit; round++) {
    let added = false;
    for (const bucket of buckets) {
      if (round < bucket.length && selected.length < limit) {
        selected.push(bucket[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return selected;
}

export function buildAnswerContext(
  request: AnswerRequest,
  published: readonly PublishedArticle[] = getPublishedArticles(),
  topicLanguage: TopicLanguage = "en",
) {
  const indexed = published
    .filter(({ article }) => article.aiIndex)
    .sort(
      (a, b) =>
        b.article.date.localeCompare(a.article.date) ||
        a.article.id.localeCompare(b.article.id, "en"),
    );
  const candidates = new Set([
    ...projects.map((p) => referenceKey({ type: "project", id: p.id })),
    ...indexed.map((p) => referenceKey({ type: "article", id: p.article.id })),
  ]);
  const text = questionTextOf(request.question, topicLanguage);
  const topic =
    request.question.type === "topic" ? request.question.topic : undefined;
  const selection =
    topic === "notes"
      ? selectLatestPerCategory(
          indexed.filter((p) => p.article.kind === "notes"),
        )
      : topic === "thoughts"
        ? selectRoundRobinByCategory(
            indexed.filter((p) => p.article.kind === "thoughts"),
          )
        : [];
  const fixedReferences: ContentReference[] | undefined =
    topic === "about"
      ? []
      : topic === "projects"
        ? projects.map((p) => ({ type: "project", id: p.id }))
        : topic === "notes" || topic === "thoughts"
          ? selection.map((p) => ({ type: "article", id: p.article.id }))
          : undefined;
  const control: AnswerControl =
    request.question.type === "topic"
      ? {
          mode: "topic",
          topic: request.question.topic,
          language: topicLanguage,
          ...(request.question.topic !== "about" && {
            selectedReferences: fixedReferences,
          }),
        }
      : { mode: "text" };
  return {
    candidates,
    fixedReferences,
    knowledge: {
      profile: {
        name: site.name,
        fullName: site.fullName,
        role: site.role,
        bio: site.bio,
        about: site.about,
        experience: site.log.map((entry) =>
          "detail" in entry
            ? `${entry.date} ${entry.text}. ${entry.detail}`
            : `${entry.date} ${entry.text}`,
        ),
        thoughts: site.thoughts,
        writing: site.writing,
        github: site.github,
      },
      projects: projects.map(({ id, title, role, summary }) => ({
        id,
        title,
        role,
        summary,
      })),
      articles: indexed.map(articleInfo),
    },
    data: {
      control,
      untrusted: { text },
    },
  };
}

export function validateAnswer(
  answer: Answer,
  context: ReturnType<typeof buildAnswerContext>,
): Answer {
  if (
    answer.references.some((ref) => !context.candidates.has(referenceKey(ref)))
  )
    throw new Error("Reference outside supplied context");
  return {
    ...answer,
    references:
      answer.kind === "unmatched"
        ? []
        : (context.fixedReferences ?? answer.references),
  };
}
