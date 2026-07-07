import { createClient } from "@supabase/supabase-js";

const MAIN_QUERY_ID = "qry_5c178f87ef70c9e8f96057b9";

const decisions = [
  {
    source_id: "src-001",
    display_order: 1,
    relevance_score: 5,
    decision: "pay",
    reason:
      "Directly answers how the payment clears: it covers the 402 handshake, EIP-3009 authorization, Circle Gateway batching, buyer deposit, and Arc settlement in one cheap source.",
    estimated_value: 96,
    max_worth_paying_atoms: 500,
  },
  {
    source_id: "src-002",
    display_order: 2,
    relevance_score: 4,
    decision: "pay",
    reason:
      "Adds distinct mechanics that src-001 only names: TransferWithAuthorization fields, validity windows, and single-use nonces, so it improves confidence without duplicating the Gateway overview.",
    estimated_value: 88,
    max_worth_paying_atoms: 350,
  },
  {
    source_id: "src-003",
    display_order: 3,
    relevance_score: 2,
    decision: "skip",
    reason:
      "Relevant to Arc as the settlement network, but its marginal value is low after src-001 already explains Arc/Gateway clearing; it focuses on chain economics rather than the gasless x402 flow.",
    estimated_value: 38,
    max_worth_paying_atoms: 150,
  },
  {
    source_id: "src-004",
    display_order: 4,
    relevance_score: 0.5,
    decision: "skip",
    reason:
      "Off-topic for this query: it explains why publishers should be paid, not how gasless USDC payments actually clear, so spending access budget here would not improve the technical answer.",
    estimated_value: 10,
    max_worth_paying_atoms: 0,
  },
  {
    source_id: "src-005",
    display_order: 5,
    relevance_score: 0.25,
    decision: "skip",
    reason:
      "Off-topic for payment clearing: agent identity and reputation may matter later, but it does not explain x402, EIP-3009 authorization, Gateway balances, or Arc settlement.",
    estimated_value: 8,
    max_worth_paying_atoms: 0,
  },
] as const;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const { data: sources, error: sourceError } = await supabase
  .from("sources")
  .select("source_id,title,abstract,tags,price_usdc_atoms")
  .in("source_id", decisions.map((decision) => decision.source_id));

if (sourceError) throw sourceError;

const byId = new Map(
  (sources ?? []).map((source) => [
    source.source_id,
    {
      title: source.title as string,
      abstract: source.abstract as string,
      tags: source.tags as string[],
      price_atoms: BigInt(source.price_usdc_atoms).toString(),
    },
  ]),
);

const rows = decisions.map((decision) => {
  const source = byId.get(decision.source_id);
  if (!source) {
    throw new Error(`Source ${decision.source_id} is missing from the registry.`);
  }

  return {
    query_id: MAIN_QUERY_ID,
    source_id: decision.source_id,
    display_order: decision.display_order,
    title: source.title,
    abstract: source.abstract,
    tags: source.tags,
    relevance_score: decision.relevance_score,
    price_atoms: source.price_atoms,
    decision: decision.decision,
    reason: decision.reason,
    estimated_value: decision.estimated_value,
    max_worth_paying_atoms: decision.max_worth_paying_atoms.toString(),
    updated_at: new Date().toISOString(),
  };
});

const { error: upsertError } = await supabase
  .from("query_plan_decisions")
  .upsert(rows, { onConflict: "query_id,source_id" });

if (upsertError) throw upsertError;

console.log(
  JSON.stringify(
    {
      query_id: MAIN_QUERY_ID,
      persisted_decision_rows: rows.length,
      paid: rows.filter((row) => row.decision === "pay").map((row) => row.source_id),
      skipped: rows.filter((row) => row.decision === "skip").map((row) => row.source_id),
    },
    null,
    2,
  ),
);
