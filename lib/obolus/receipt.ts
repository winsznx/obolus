import { getAddress } from "viem";
import {
  getGatewayBalanceSnapshot,
  type GatewayBalanceSnapshot,
} from "./gateway-balances.ts";
import { atomsToUsdc } from "./money.ts";
import { createServiceClient } from "./source-registry.ts";
import { contextAssetKindLabel } from "./context-assets.ts";
import type { VerifiedClaim } from "./synthesize.ts";
import {
  getBatchedPaymentVerification,
  type PaymentVerificationState,
  VERIFICATION_MECHANISM_NOTE,
} from "./verification-links.ts";

type QueryRunRow = {
  query_id: string;
  created_at: string;
  updated_at: string;
  query: string;
  budget_atoms: string | number;
  access_cap_atoms: string | number;
  royalty_pool_atoms: string | number;
  reserve_atoms: string | number;
  planned_access_spend_atoms: string | number;
  status: string;
};

type DecisionRow = {
  source_id: string;
  display_order: number;
  title: string;
  abstract: string;
  source_kind?: string;
  tags: string[];
  relevance_score: string | number;
  price_atoms: string | number;
  decision: "pay" | "skip";
  reason: string;
  estimated_value: string | number;
  max_worth_paying_atoms: string | number;
};

type PaymentRow = {
  source_id: string;
  kind: "toll" | "royalty";
  created_at: string;
  updated_at: string;
  amount_atoms: string | number;
  recipient_wallet: string;
  settlement_id: string | null;
  status: "reserved" | "paid" | "failed" | "skipped";
  error_message: string | null;
  raw: Record<string, unknown>;
};

type SynthesisRow = {
  answer: string;
  claims: VerifiedClaim[];
  all_quotes_verified: boolean;
};

type WeightRow = {
  source_id: string;
  verified_claim_credit_units: string | number;
  weight: string;
  royalty_atoms: string | number;
};

type SourceRow = {
  source_id: string;
  title: string;
  author_wallet: string;
  source_kind: string;
};

export type ReceiptDecision = {
  source_id: string;
  display_order: number;
  title: string;
  source_kind: string;
  source_kind_label: string;
  abstract: string;
  tags: string[];
  relevance_score: string;
  price_atoms: string;
  price_usdc: string;
  decision: "pay" | "skip";
  reason: string;
  estimated_value: string;
  max_worth_paying_atoms: string;
};

export type ReceiptPayment = {
  source_id: string;
  title: string;
  kind: "toll" | "royalty";
  amount_atoms: string;
  amount_usdc: string;
  recipient_wallet: string;
  settlement_id: string | null;
  status: "reserved" | "paid" | "failed" | "skipped";
  verification_state: PaymentVerificationState;
  verification_label: string;
  verification_detail: string;
  error_message: string | null;
};

export type ReceiptWeight = {
  source_id: string;
  title: string;
  verified_claim_credit_units: string;
  weight: string;
  royalty_atoms: string;
  royalty_usdc: string;
};

export type ReceiptGatewayBalance = GatewayBalanceSnapshot & {
  source_ids: string[];
  source_titles: string[];
};

export type ReceiptData = {
  query_id: string;
  query: string;
  created_at: string;
  status: string;
  network: "Arc Testnet";
  budget_atoms: string;
  budget_usdc: string;
  access_cap_atoms: string;
  access_cap_usdc: string;
  royalty_pool_atoms: string;
  royalty_pool_usdc: string;
  reserve_atoms: string;
  reserve_usdc: string;
  planned_access_spend_atoms: string;
  planned_access_spend_usdc: string;
  total_spent_atoms: string;
  total_spent_usdc: string;
  budget_saved_atoms: string;
  budget_saved_usdc: string;
  decisions: ReceiptDecision[];
  paid_decisions: ReceiptDecision[];
  skipped_decisions: ReceiptDecision[];
  answer: string;
  all_quotes_verified: boolean;
  claims: VerifiedClaim[];
  tolls: ReceiptPayment[];
  royalties: ReceiptPayment[];
  weights: ReceiptWeight[];
  toll_only_sources: ReceiptWeight[];
  live_gateway_balances: ReceiptGatewayBalance[];
  verification_note: string;
};

function atomString(value: string | number) {
  return BigInt(value).toString();
}

function amountView(value: string | number | bigint) {
  const atoms = BigInt(value);
  return {
    atoms: atoms.toString(),
    usdc: atomsToUsdc(atoms),
  };
}

export async function loadReceipt(queryId: string): Promise<ReceiptData | null> {
  const supabase = createServiceClient();
  const [
    runResult,
    decisionResult,
    synthesisResult,
    weightResult,
    paymentResult,
    sourceResult,
  ] = await Promise.all([
    supabase.from("query_runs").select("*").eq("query_id", queryId).maybeSingle(),
    supabase
      .from("query_plan_decisions")
      .select("*")
      .eq("query_id", queryId)
      .order("display_order"),
    supabase
      .from("query_syntheses")
      .select("answer,claims,all_quotes_verified")
      .eq("query_id", queryId)
      .maybeSingle(),
    supabase
      .from("source_contribution_weights")
      .select("source_id,verified_claim_credit_units,weight,royalty_atoms")
      .eq("query_id", queryId)
      .order("source_id"),
    supabase
      .from("access_payments")
      .select("*")
      .eq("query_id", queryId)
      .order("kind")
      .order("source_id"),
    supabase.from("sources").select("source_id,title,author_wallet,source_kind"),
  ]);

  if (runResult.error) throw new Error(`Failed to load query run: ${runResult.error.message}`);
  if (!runResult.data) return null;
  if (decisionResult.error) {
    throw new Error(`Failed to load pay/skip decisions: ${decisionResult.error.message}`);
  }
  if (synthesisResult.error) {
    throw new Error(`Failed to load synthesis: ${synthesisResult.error.message}`);
  }
  if (!synthesisResult.data) {
    throw new Error(`Receipt ${queryId} has no persisted synthesis.`);
  }
  if (weightResult.error) {
    throw new Error(`Failed to load contribution weights: ${weightResult.error.message}`);
  }
  if (paymentResult.error) {
    throw new Error(`Failed to load access payments: ${paymentResult.error.message}`);
  }
  if (sourceResult.error) throw new Error(`Failed to load sources: ${sourceResult.error.message}`);

  const run = runResult.data as QueryRunRow;
  const decisions = (decisionResult.data ?? []) as DecisionRow[];
  if (decisions.length === 0) {
    throw new Error(`Receipt ${queryId} has no persisted pay/skip plan decisions.`);
  }

  const synthesis = synthesisResult.data as SynthesisRow;
  const sourcesById = new Map(
    ((sourceResult.data ?? []) as SourceRow[]).map((source) => [source.source_id, source]),
  );
  const weightsById = new Map(
    ((weightResult.data ?? []) as WeightRow[]).map((weight) => [weight.source_id, weight]),
  );

  const receiptDecisions = decisions.map((decision): ReceiptDecision => {
    const price = amountView(decision.price_atoms);
    return {
      source_id: decision.source_id,
      display_order: decision.display_order,
      title: decision.title,
      source_kind: decision.source_kind ?? "article",
      source_kind_label: contextAssetKindLabel(decision.source_kind ?? "article"),
      abstract: decision.abstract,
      tags: decision.tags,
      relevance_score: Number(decision.relevance_score).toFixed(2),
      price_atoms: price.atoms,
      price_usdc: price.usdc,
      decision: decision.decision,
      reason: decision.reason,
      estimated_value: Number(decision.estimated_value).toFixed(0),
      max_worth_paying_atoms: atomString(decision.max_worth_paying_atoms),
    };
  });

  const payments = ((paymentResult.data ?? []) as PaymentRow[]).map((payment): ReceiptPayment => {
    const amount = amountView(payment.amount_atoms);
    const source = sourcesById.get(payment.source_id);
    const verification = getBatchedPaymentVerification(payment);
    return {
      source_id: payment.source_id,
      title: source?.title ?? payment.source_id,
      kind: payment.kind,
      amount_atoms: amount.atoms,
      amount_usdc: amount.usdc,
      recipient_wallet: payment.recipient_wallet,
      settlement_id: payment.settlement_id,
      status: payment.status,
      verification_state: verification.state,
      verification_label: verification.label,
      verification_detail: verification.detail,
      error_message: payment.error_message,
    };
  });

  const weightRows = ((weightResult.data ?? []) as WeightRow[]).map((weight): ReceiptWeight => {
    const royalty = amountView(weight.royalty_atoms);
    const source = sourcesById.get(weight.source_id);
    return {
      source_id: weight.source_id,
      title: source?.title ?? weight.source_id,
      verified_claim_credit_units: atomString(weight.verified_claim_credit_units),
      weight: weight.weight,
      royalty_atoms: royalty.atoms,
      royalty_usdc: royalty.usdc,
    };
  });

  const tolls = payments.filter((payment) => payment.kind === "toll");
  const royalties = payments.filter((payment) => payment.kind === "royalty");
  const paidTollSourceIds = new Set(
    tolls.filter((payment) => payment.status === "paid").map((payment) => payment.source_id),
  );
  const tollOnlySources = [...paidTollSourceIds]
    .filter((sourceId) => {
      const weight = weightsById.get(sourceId);
      return !weight || BigInt(weight.royalty_atoms) === BigInt(0);
    })
    .map((sourceId): ReceiptWeight => {
      const source = sourcesById.get(sourceId);
      const weight = weightsById.get(sourceId);
      return {
        source_id: sourceId,
        title: source?.title ?? sourceId,
        verified_claim_credit_units: weight ? atomString(weight.verified_claim_credit_units) : "0",
        weight: weight?.weight ?? "0.000000",
        royalty_atoms: "0",
        royalty_usdc: "0",
      };
    });

  const paidSpend = payments
    .filter((payment) => payment.status === "paid")
    .reduce((sum, payment) => sum + BigInt(payment.amount_atoms), BigInt(0));
  const budget = amountView(run.budget_atoms);
  const accessCap = amountView(run.access_cap_atoms);
  const royaltyPool = amountView(run.royalty_pool_atoms);
  const reserve = amountView(run.reserve_atoms);
  const plannedAccessSpend = amountView(run.planned_access_spend_atoms);
  const savedAccessAtoms =
    BigInt(run.access_cap_atoms) - BigInt(run.planned_access_spend_atoms);
  const budgetSaved = amountView(savedAccessAtoms < BigInt(0) ? BigInt(0) : savedAccessAtoms);
  const paidRecipientWallets = [
    ...new Set(
      payments
        .filter((payment) => payment.status === "paid")
        .map((payment) => getAddress(payment.recipient_wallet as `0x${string}`)),
    ),
  ];
  const liveGatewayBalances = await Promise.all(
    paidRecipientWallets.map(async (wallet): Promise<ReceiptGatewayBalance> => {
      const balance = await getGatewayBalanceSnapshot(wallet);
      const walletSources = ((sourceResult.data ?? []) as SourceRow[]).filter(
        (source) => source.author_wallet.toLowerCase() === wallet.toLowerCase(),
      );
      return {
        ...balance,
        source_ids: walletSources.map((source) => source.source_id),
        source_titles: walletSources.map((source) => source.title),
      };
    }),
  );

  return {
    query_id: run.query_id,
    query: run.query,
    created_at: run.created_at,
    status: run.status,
    network: "Arc Testnet",
    budget_atoms: budget.atoms,
    budget_usdc: budget.usdc,
    access_cap_atoms: accessCap.atoms,
    access_cap_usdc: accessCap.usdc,
    royalty_pool_atoms: royaltyPool.atoms,
    royalty_pool_usdc: royaltyPool.usdc,
    reserve_atoms: reserve.atoms,
    reserve_usdc: reserve.usdc,
    planned_access_spend_atoms: plannedAccessSpend.atoms,
    planned_access_spend_usdc: plannedAccessSpend.usdc,
    total_spent_atoms: paidSpend.toString(),
    total_spent_usdc: atomsToUsdc(paidSpend),
    budget_saved_atoms: budgetSaved.atoms,
    budget_saved_usdc: budgetSaved.usdc,
    decisions: receiptDecisions,
    paid_decisions: receiptDecisions.filter((decision) => decision.decision === "pay"),
    skipped_decisions: receiptDecisions.filter((decision) => decision.decision === "skip"),
    answer: synthesis.answer,
    all_quotes_verified: synthesis.all_quotes_verified,
    claims: synthesis.claims,
    tolls,
    royalties,
    weights: weightRows,
    toll_only_sources: tollOnlySources,
    live_gateway_balances: liveGatewayBalances,
    verification_note: VERIFICATION_MECHANISM_NOTE,
  };
}
