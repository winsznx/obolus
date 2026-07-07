import { connection, NextResponse } from "next/server";
import { atomsToUsdc } from "@/lib/obolus/money";
import { createServiceClient } from "@/lib/obolus/source-registry";
import { contextAssetKindLabel } from "@/lib/obolus/context-assets";

type SourceDirectoryRow = {
  source_id: string;
  title: string;
  abstract: string;
  tags: string[] | null;
  price_usdc_atoms: string | number;
  author_wallet: string;
  source_url: string | null;
  source_kind: string;
  chunk_count: number;
};

function sampleQuestion(title: string, tags: string[]) {
  const joinedTags = tags.slice(0, 3).join(", ");
  if (joinedTags) return `What should I know about ${joinedTags}?`;
  return `What does "${title}" explain?`;
}

export async function GET() {
  await connection();

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("sources")
    .select("source_id,title,abstract,tags,price_usdc_atoms,author_wallet,source_url,source_kind,chunk_count")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Failed to load source directory.", message: error.message },
      { status: 500 },
    );
  }

  const sources = (data ?? []) as SourceDirectoryRow[];

  return NextResponse.json({
    sources: sources.map((source) => ({
      source_id: source.source_id,
      title: source.title,
      abstract: source.abstract,
      tags: source.tags ?? [],
      price_atoms: BigInt(source.price_usdc_atoms).toString(),
      price_usdc: atomsToUsdc(BigInt(source.price_usdc_atoms)),
      author_wallet: source.author_wallet,
      source_url: source.source_url,
      source_kind: source.source_kind,
      source_kind_label: contextAssetKindLabel(source.source_kind),
      chunk_count: source.chunk_count,
      sample_question: sampleQuestion(source.title, source.tags ?? []),
    })),
  });
}
