import { OBOLUS_SOURCE_SEEDS } from "../lib/obolus/source-data.ts";
import {
  assertDistinctSourceWallets,
  getSourceWalletAddress,
} from "../lib/obolus/source-wallets.ts";
import { createServiceClient } from "../lib/obolus/source-registry.ts";

const supabase = createServiceClient();
const sourceIds = OBOLUS_SOURCE_SEEDS.map((source) => source.source_id);
assertDistinctSourceWallets(sourceIds);

const rows = OBOLUS_SOURCE_SEEDS.map((source) => ({
  ...source,
  price_usdc_atoms: source.price_usdc_atoms.toString(),
  author_wallet: getSourceWalletAddress(source.source_id),
}));

const { error } = await supabase.from("sources").upsert(rows, {
  onConflict: "source_id",
});

if (error) {
  throw new Error(`Failed to seed Obolus sources: ${error.message}`);
}

console.log("Seeded Obolus sources with distinct author wallets:");
for (const row of rows) {
  console.log(`${row.source_id}: ${row.author_wallet}`);
}
