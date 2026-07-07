export const OBOLUS_TEXT_EMBEDDING_MODEL = "obolus-hash-embedding-v1";
export const OBOLUS_TEXT_EMBEDDING_DIMENSIONS = 128;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "have",
  "how",
  "in",
  "into",
  "is",
  "it",
  "its",
  "of",
  "on",
  "or",
  "that",
  "the",
  "their",
  "this",
  "to",
  "with",
  "why",
]);

function hashToken(token: string) {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function tokenizeForEmbedding(text: string) {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[a-z0-9][a-z0-9-]{1,}/g)
    ?.filter((token) => !STOP_WORDS.has(token)) ?? [];
}

export function embedText(text: string) {
  const vector = Array.from({ length: OBOLUS_TEXT_EMBEDDING_DIMENSIONS }, () => 0);
  const tokens = tokenizeForEmbedding(text);

  for (const token of tokens) {
    const hash = hashToken(token);
    const index = hash % OBOLUS_TEXT_EMBEDDING_DIMENSIONS;
    const sign = hash & 1 ? 1 : -1;
    vector[index] += sign;
  }

  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (magnitude === 0) return vector;

  return vector.map((value) => Number((value / magnitude).toFixed(6)));
}

export function cosineSimilarity(left: number[], right: number[]) {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] * left[index];
    rightMagnitude += right[index] * right[index];
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / Math.sqrt(leftMagnitude * rightMagnitude);
}

export function parseStoredEmbedding(value: unknown): number[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((entry) => (typeof entry === "number" ? entry : Number(entry)))
    .filter((entry) => Number.isFinite(entry));
}
