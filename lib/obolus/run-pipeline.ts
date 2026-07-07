import { randomUUID } from "node:crypto";
import { getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { acquireSources, type AcquireSourceResult } from "./acquire.ts";
import { getGatewayBalanceSnapshot } from "./gateway-balances.ts";
import { atomsToUsdc } from "./money.ts";
import { settleRoyalties, type RoyaltySettlementResult } from "./settle.ts";
import { createServiceClient } from "./source-registry.ts";
import {
  allQuotesVerified,
  attributeAnswer,
  computeContributionWeights,
  getQueryRunBudget,
  loadPaidSourceContents,
  persistSynthesisResult,
  synthesizeAnswer,
  type ContributionWeight,
  type VerifiedClaim,
} from "./synthesize.ts";
import type { PaySkipDecision } from "./pay-skip.ts";

export const DEFAULT_MAX_RUN_BUDGET_ATOMS = BigInt(3_000);

export type RunTraceEvent =
  | {
      type: "start";
      query_id: string;
      query: string;
      budget_atoms: string;
      budget_usdc: string;
      max_run_budget_atoms: string;
      funding_mode: "sponsored" | "testnet_wallet";
    }
  | {
      type: "balance_before";
      buyer_address: string;
      available_atoms: string;
      available_usdc: string;
    }
  | { type: "discovery"; candidate_count: number; source_ids: string[] }
  | {
      type: "pay_skip";
      decisions: PaySkipDecision[];
      final_pay_list: string[];
    }
  | { type: "acquire"; payment: AcquireSourceResult }
  | { type: "synthesis"; answer: string }
  | {
      type: "attribution";
      claim_count: number;
      all_quotes_verified: boolean;
      claims: VerifiedClaim[];
    }
  | {
      type: "weights";
      royalty_pool_atoms: string;
      weights: ContributionWeight[];
    }
  | { type: "settle"; royalty: RoyaltySettlementResult }
  | {
      type: "balance_after";
      buyer_address: string;
      available_atoms: string;
      available_usdc: string;
      debit_atoms: string;
      debit_usdc: string;
    }
  | {
      type: "complete";
      query_id: string;
      receipt_url: string;
      answer: string;
      total_toll_spend_atoms: string;
      total_royalty_spend_atoms: string;
      total_spend_atoms: string;
    };

export type RunPipelineResult = {
  query_id: string;
  receipt_url: string;
  answer: string;
  toll_payments: AcquireSourceResult[];
  royalties: RoyaltySettlementResult[];
  weights: ContributionWeight[];
};

export function maxRunBudgetAtoms() {
  return BigInt(process.env.OBOLUS_MAX_RUN_BUDGET_ATOMS ?? DEFAULT_MAX_RUN_BUDGET_ATOMS);
}

export function newQueryId() {
  return `qry_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

async function updateRunStatus(queryId: string, status: "complete" | "complete_with_failures" | "failed") {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("query_runs")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("query_id", queryId);

  if (error) {
    throw new Error(`Failed to update query run status: ${error.message}`);
  }
}

export async function runObolusPipeline({
  query,
  budget_atoms,
  base_url,
  payer_private_key,
  funding_mode = "sponsored",
  onEvent,
}: {
  query: string;
  budget_atoms: string | number | bigint;
  base_url: string;
  payer_private_key?: `0x${string}`;
  funding_mode?: "sponsored" | "testnet_wallet";
  onEvent: (event: RunTraceEvent) => Promise<void> | void;
}): Promise<RunPipelineResult> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) throw new Error("Question is required.");

  const budgetAtoms = BigInt(budget_atoms);
  const maxBudget = maxRunBudgetAtoms();
  if (budgetAtoms <= BigInt(0)) throw new Error("Budget must be positive.");
  if (budgetAtoms > maxBudget) {
    throw new Error(
      `Budget ${budgetAtoms.toString()} exceeds per-run cap ${maxBudget.toString()} atoms.`,
    );
  }

  const buyerPrivateKey =
    payer_private_key ?? (process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined);
  if (!buyerPrivateKey) throw new Error("Missing buyer private key.");
  const buyer = getAddress(privateKeyToAccount(buyerPrivateKey).address);
  const queryId = newQueryId();

  await onEvent({
    type: "start",
    query_id: queryId,
    query: trimmedQuery,
    budget_atoms: budgetAtoms.toString(),
    budget_usdc: atomsToUsdc(budgetAtoms),
    max_run_budget_atoms: maxBudget.toString(),
    funding_mode,
  });

  const buyerBefore = await getGatewayBalanceSnapshot(buyer);
  await onEvent({
    type: "balance_before",
    buyer_address: buyerBefore.address,
    available_atoms: buyerBefore.available_atoms,
    available_usdc: buyerBefore.available_usdc,
  });

  const acquire = await acquireSources({
    query: trimmedQuery,
    budget_atoms: budgetAtoms,
    query_id: queryId,
    base_url,
    buyer_private_key: buyerPrivateKey,
    onEvent: async (event) => {
      if (event.type === "discovery") {
        await onEvent(event);
      } else if (event.type === "pay_skip") {
        await onEvent(event);
      } else {
        await onEvent(event);
      }
    },
  });

  const paidSourcesForSynthesis = await loadPaidSourceContents(queryId, {
    retrievalText: trimmedQuery,
  });
  if (paidSourcesForSynthesis.length === 0) {
    await updateRunStatus(queryId, "failed");
    throw new Error("No sources were paid, so the run cannot synthesize a grounded answer.");
  }

  const runBudget = await getQueryRunBudget(queryId);
  const answer = await synthesizeAnswer({
    query: trimmedQuery,
    paidSources: paidSourcesForSynthesis,
  });
  await onEvent({ type: "synthesis", answer });

  const paidSourcesForAttribution = await loadPaidSourceContents(queryId, {
    retrievalText: `${trimmedQuery}\n\n${answer}`,
  });
  const verifiedClaims = await attributeAnswer({
    query: trimmedQuery,
    answer,
    paidSources: paidSourcesForAttribution,
  });
  const verified = allQuotesVerified(verifiedClaims);
  await onEvent({
    type: "attribution",
    claim_count: verifiedClaims.length,
    all_quotes_verified: verified,
    claims: verifiedClaims,
  });

  if (!verified) {
    await persistSynthesisResult({
      queryId,
      answer,
      verifiedClaims,
      weights: paidSourcesForAttribution.map((source) => ({
        source_id: source.source_id,
        title: source.title,
        verified_claim_credit_units: "0",
        weight: "0.000000",
        royalty_atoms: "0",
      })),
    });
    await updateRunStatus(queryId, "failed");
    throw new Error("Attribution failed the exact-substring gate; royalties were not settled.");
  }

  const weights = computeContributionWeights({
    paidSources: paidSourcesForAttribution,
    verifiedClaims,
    royaltyPoolAtoms: BigInt(runBudget.royalty_pool_atoms),
  });
  await persistSynthesisResult({
    queryId,
    answer,
    verifiedClaims,
    weights,
  });
  await onEvent({
    type: "weights",
    royalty_pool_atoms: runBudget.royalty_pool_atoms,
    weights,
  });

  const settlement = await settleRoyalties({
    query_id: queryId,
    base_url,
    buyer_private_key: buyerPrivateKey,
    onEvent: async (royalty) => {
      await onEvent({ type: "settle", royalty });
    },
  });

  const finalStatus =
    acquire.status === "failed" || settlement.status === "complete_with_failures"
      ? "complete_with_failures"
      : "complete";
  await updateRunStatus(queryId, finalStatus);

  const buyerAfter = await getGatewayBalanceSnapshot(buyer);
  const debit = BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms);
  await onEvent({
    type: "balance_after",
    buyer_address: buyerAfter.address,
    available_atoms: buyerAfter.available_atoms,
    available_usdc: buyerAfter.available_usdc,
    debit_atoms: debit.toString(),
    debit_usdc: atomsToUsdc(debit),
  });

  const totalTolls = BigInt(acquire.total_new_toll_spend_atoms);
  const totalRoyalties = BigInt(settlement.total_new_royalty_spend_atoms);
  const receiptUrl = `/receipt/${queryId}`;
  await onEvent({
    type: "complete",
    query_id: queryId,
    receipt_url: receiptUrl,
    answer,
    total_toll_spend_atoms: totalTolls.toString(),
    total_royalty_spend_atoms: totalRoyalties.toString(),
    total_spend_atoms: (totalTolls + totalRoyalties).toString(),
  });

  return {
    query_id: queryId,
    receipt_url: receiptUrl,
    answer,
    toll_payments: acquire.payments,
    royalties: settlement.royalties,
    weights,
  };
}
