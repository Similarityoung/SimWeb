import "server-only";
import type { TopicLanguage } from "./contract";

// RFC 4647 §2.1 basic language-range: (1*8ALPHA *("-" 1*8alphanum)) / "*"
const LANGUAGE_RANGE = /^(?:\*|[a-z]{1,8}(?:-[a-z0-9]{1,8})*)$/i;
// RFC 9110 §12.4.2 weight: OWS ";" OWS "q=" qvalue
const WEIGHT_PARAM = /^q=(0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$/i;
const MAX_ACCEPT_LANGUAGE_LENGTH = 2048;

export function resolveTopicLanguage(
  acceptLanguage: string | null | undefined,
): TopicLanguage {
  if (!acceptLanguage || acceptLanguage.length > MAX_ACCEPT_LANGUAGE_LENGTH)
    return "en";

  let bestTag: string | undefined;
  let bestWeight = 0;

  for (const rawEntry of acceptLanguage.split(",")) {
    const entry = rawEntry.trim();
    if (!entry) continue;
    const parts = entry.split(";");
    if (parts.length > 2) continue;

    const tag = parts[0].trim();
    if (!LANGUAGE_RANGE.test(tag)) continue;

    let weight = 1;
    if (parts.length === 2) {
      const match = WEIGHT_PARAM.exec(parts[1].trim());
      if (!match) continue;
      weight = Number(match[1]);
    }
    if (weight <= 0) continue;

    // Strictly greater preserves header order on equal q-values.
    if (weight > bestWeight) {
      bestWeight = weight;
      bestTag = tag;
    }
  }

  if (!bestTag) return "en";
  return bestTag.toLowerCase().split("-")[0] === "zh" ? "zh-CN" : "en";
}
