import { createServiceClient } from "./source-registry.ts";
import {
  cosineSimilarity,
  embedText,
  OBOLUS_TEXT_EMBEDDING_MODEL,
  parseStoredEmbedding,
} from "./text-embedding.ts";

export type RetrievedSourceChunk = {
  source_id: string;
  chunk_index: number;
  content: string;
  similarity: number;
  embedding_model: string;
};

type SourceChunkRow = {
  source_id: string;
  chunk_index: number;
  content: string;
  embedding: unknown;
  embedding_model: string;
};

function maxChunksPerSource() {
  return Number(process.env.OBOLUS_RETRIEVAL_CHUNKS_PER_SOURCE ?? "4");
}

function compareChunks(left: RetrievedSourceChunk, right: RetrievedSourceChunk) {
  if (left.similarity !== right.similarity) return right.similarity - left.similarity;
  return left.chunk_index - right.chunk_index;
}

export async function loadRelevantChunksForSources({
  sourceIds,
  retrievalText,
  limitPerSource = maxChunksPerSource(),
}: {
  sourceIds: readonly string[];
  retrievalText: string;
  limitPerSource?: number;
}) {
  const uniqueSourceIds = [...new Set(sourceIds)];
  if (uniqueSourceIds.length === 0) return new Map<string, RetrievedSourceChunk[]>();

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("source_chunks")
    .select("source_id,chunk_index,content,embedding,embedding_model")
    .in("source_id", uniqueSourceIds)
    .order("source_id")
    .order("chunk_index");

  if (error) {
    throw new Error(`Failed to load source chunks: ${error.message}`);
  }

  const queryEmbedding = retrievalText.trim() ? embedText(retrievalText) : [];
  const grouped = new Map<string, RetrievedSourceChunk[]>();

  for (const row of (data ?? []) as SourceChunkRow[]) {
    const embedding = parseStoredEmbedding(row.embedding);
    const similarity =
      queryEmbedding.length > 0 && embedding.length > 0
        ? cosineSimilarity(queryEmbedding, embedding)
        : 0;

    const chunk = {
      source_id: row.source_id,
      chunk_index: row.chunk_index,
      content: row.content,
      similarity,
      embedding_model: row.embedding_model || OBOLUS_TEXT_EMBEDDING_MODEL,
    } satisfies RetrievedSourceChunk;

    grouped.set(row.source_id, [...(grouped.get(row.source_id) ?? []), chunk]);
  }

  for (const [sourceId, chunks] of grouped.entries()) {
    grouped.set(sourceId, chunks.sort(compareChunks).slice(0, limitPerSource));
  }

  return grouped;
}
