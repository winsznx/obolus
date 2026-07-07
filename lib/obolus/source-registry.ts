import { createClient } from "@supabase/supabase-js";
import {
  createPostgresCompatClient,
  shouldUsePostgres,
} from "./postgres-compat.ts";
import type { ContextAssetKind } from "./context-assets.ts";

export type ObolusSource = {
  source_id: string;
  title: string;
  abstract: string;
  full_content: string;
  tags: string[];
  price_usdc_atoms: string | number;
  author_wallet: `0x${string}`;
  source_url: string | null;
  source_kind: ContextAssetKind;
  content_sha256: string | null;
  chunk_count: number;
  embedding_model: string | null;
};

export function sourcePriceAtoms(source: Pick<ObolusSource, "price_usdc_atoms">) {
  return BigInt(source.price_usdc_atoms);
}

export function createServiceClient(): any {
  if (shouldUsePostgres()) {
    return createPostgresCompatClient();
  }

  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export async function getSourceById(sourceId: string): Promise<ObolusSource | null> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from("sources")
    .select(
      "source_id,title,abstract,full_content,tags,price_usdc_atoms,author_wallet,source_url,source_kind,content_sha256,chunk_count,embedding_model",
    )
    .eq("source_id", sourceId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read source registry: ${error.message}`);
  }

  return data as ObolusSource | null;
}

export type ObolusSourceAccessMetadata = Omit<ObolusSource, "full_content">;

export async function getSourceAccessMetadataById(
  sourceId: string,
): Promise<ObolusSourceAccessMetadata | null> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from("sources")
    .select(
      "source_id,title,abstract,tags,price_usdc_atoms,author_wallet,source_url,source_kind,content_sha256,chunk_count,embedding_model",
    )
    .eq("source_id", sourceId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read source metadata: ${error.message}`);
  }

  return data as ObolusSourceAccessMetadata | null;
}
