export const CONTEXT_ASSET_KINDS = [
  "dev",
  "article",
  "brief",
  "benchmark",
  "dataset",
  "transcript",
  "api_result",
  "security_note",
  "checklist",
] as const;

export type ContextAssetKind = (typeof CONTEXT_ASSET_KINDS)[number];

const CONTEXT_ASSET_KIND_SET = new Set<string>(CONTEXT_ASSET_KINDS);

export function isContextAssetKind(value: string): value is ContextAssetKind {
  return CONTEXT_ASSET_KIND_SET.has(value);
}

export function normalizeContextAssetKind(value: string | null | undefined): ContextAssetKind {
  if (!value) return "article";
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return isContextAssetKind(normalized) ? normalized : "article";
}

export function contextAssetKindLabel(kind: string) {
  const normalized = normalizeContextAssetKind(kind);
  return normalized
    .split("_")
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}
