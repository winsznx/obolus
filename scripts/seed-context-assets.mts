import { OBOLUS_CONTEXT_ASSET_SEEDS } from "../lib/obolus/source-data.ts";
import { createServiceClient } from "../lib/obolus/source-registry.ts";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";
import { chunkArticleText } from "../lib/obolus/ingest.ts";
import {
  embedText,
  OBOLUS_TEXT_EMBEDDING_MODEL,
} from "../lib/obolus/text-embedding.ts";

const supabase = createServiceClient();

function walletFor(sourceId: string) {
  return getSourceWalletAddress(sourceId);
}

for (const asset of OBOLUS_CONTEXT_ASSET_SEEDS) {
  const chunks = chunkArticleText(asset.full_content);
  const authorWallet = walletFor(asset.wallet_source_id);

  const { error: sourceError } = await supabase.from("sources").upsert(
    {
      source_id: asset.source_id,
      title: asset.title,
      abstract: asset.abstract,
      tags: asset.tags,
      full_content: asset.full_content,
      price_usdc_atoms: asset.price_usdc_atoms.toString(),
      author_wallet: authorWallet,
      source_url: null,
      source_kind: asset.source_kind,
      content_sha256: null,
      extracted_at: new Date().toISOString(),
      chunk_count: chunks.length,
      embedding_model: OBOLUS_TEXT_EMBEDDING_MODEL,
    },
    { onConflict: "source_id" },
  );

  if (sourceError) {
    throw new Error(`Failed to seed context asset ${asset.source_id}: ${sourceError.message}`);
  }

  const { error: deleteError } = await supabase
    .from("source_chunks")
    .delete()
    .eq("source_id", asset.source_id);

  if (deleteError) {
    throw new Error(`Failed to clear chunks for ${asset.source_id}: ${deleteError.message}`);
  }

  const { error: chunkError } = await supabase.from("source_chunks").insert(
    chunks.map((content, chunkIndex) => ({
      source_id: asset.source_id,
      chunk_index: chunkIndex,
      content,
      content_chars: content.length,
      embedding: embedText(content),
      embedding_model: OBOLUS_TEXT_EMBEDDING_MODEL,
    })),
  );

  if (chunkError) {
    throw new Error(`Failed to seed chunks for ${asset.source_id}: ${chunkError.message}`);
  }

  console.log(
    JSON.stringify({
      source_id: asset.source_id,
      source_kind: asset.source_kind,
      price_atoms: asset.price_usdc_atoms.toString(),
      author_wallet: authorWallet,
      chunk_count: chunks.length,
    }),
  );
}

console.log(`Seeded ${OBOLUS_CONTEXT_ASSET_SEEDS.length} context assets.`);
