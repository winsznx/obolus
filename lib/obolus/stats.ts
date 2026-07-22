import { atomsToUsdc } from "./money.ts";
import { createServiceClient } from "./source-registry.ts";

type PaymentRow = {
  kind: "toll" | "royalty";
  amount_atoms: string | number;
  recipient_wallet: string;
  status: string;
};

type DecisionRow = {
  decision: "pay" | "skip";
  price_atoms: string | number;
};

type WithdrawalRow = {
  tx_hash: string | null;
  status: string;
};

export type ProductStats = {
  research_runs: number;
  nanopayments_paid: number;
  tolls_paid: number;
  royalties_paid: number;
  usdc_paid: string;
  distinct_recipients: number;
  registered_sources: number;
  skipped_decisions: number;
  budget_saved_usdc: string;
  onchain_withdrawals: number;
};

export async function loadProductStats(): Promise<ProductStats> {
  const supabase = createServiceClient();

  const [runsResult, paymentsResult, decisionsResult, sourcesResult, withdrawalsResult] =
    await Promise.all([
      supabase.from("query_runs").select("query_id"),
      supabase.from("access_payments").select("kind,amount_atoms,recipient_wallet,status"),
      supabase.from("query_plan_decisions").select("decision,price_atoms"),
      supabase.from("sources").select("source_id"),
      supabase.from("creator_withdrawals").select("tx_hash,status"),
    ]);

  for (const result of [
    runsResult,
    paymentsResult,
    decisionsResult,
    sourcesResult,
    withdrawalsResult,
  ]) {
    if (result.error) {
      throw new Error(`Failed to load product stats: ${result.error.message}`);
    }
  }

  const payments = (paymentsResult.data ?? []) as PaymentRow[];
  const paid = payments.filter((row) => row.status === "paid");
  const paidAtoms = paid.reduce((total, row) => total + BigInt(row.amount_atoms), BigInt(0));
  const recipients = new Set(paid.map((row) => row.recipient_wallet.toLowerCase()));

  const decisions = (decisionsResult.data ?? []) as DecisionRow[];
  const skipped = decisions.filter((row) => row.decision === "skip");
  const savedAtoms = skipped.reduce((total, row) => total + BigInt(row.price_atoms), BigInt(0));

  const withdrawals = (withdrawalsResult.data ?? []) as WithdrawalRow[];

  return {
    research_runs: (runsResult.data ?? []).length,
    nanopayments_paid: paid.length,
    tolls_paid: paid.filter((row) => row.kind === "toll").length,
    royalties_paid: paid.filter((row) => row.kind === "royalty").length,
    usdc_paid: atomsToUsdc(paidAtoms),
    distinct_recipients: recipients.size,
    registered_sources: (sourcesResult.data ?? []).length,
    skipped_decisions: skipped.length,
    budget_saved_usdc: atomsToUsdc(savedAtoms),
    onchain_withdrawals: withdrawals.filter((row) => Boolean(row.tx_hash)).length,
  };
}
