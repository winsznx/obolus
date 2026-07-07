import { createServiceClient } from "./source-registry.ts";

export type DiscoveryCandidate = {
  source_id: string;
  title: string;
  abstract: string;
  source_kind: string;
  tags: string[];
  price_usdc_atoms: string;
  author_wallet: `0x${string}`;
  relevance_score: number;
};

type DiscoveryRow = Omit<DiscoveryCandidate, "price_usdc_atoms"> & {
  price_usdc_atoms: string | number;
};

export async function discoverSources(
  query: string,
  topK = 5,
): Promise<DiscoveryCandidate[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("discover_sources", {
    query_text: trimmed,
    result_limit: topK,
  });

  if (error) {
    throw new Error(`Source discovery failed: ${error.message}`);
  }

  return ((data ?? []) as DiscoveryRow[]).map((row) => ({
    source_id: row.source_id,
    title: row.title,
    abstract: row.abstract,
    source_kind: row.source_kind ?? "article",
    tags: row.tags,
    price_usdc_atoms: BigInt(row.price_usdc_atoms).toString(),
    author_wallet: row.author_wallet,
    relevance_score: row.relevance_score,
  }));
}
