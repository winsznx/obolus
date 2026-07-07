import { GatewayClient, CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { createHash } from "node:crypto";
import { getAddress } from "viem";
import { OBOLUS_MAX_SOURCE_PAYMENT_ATOMS } from "./source-data.ts";
import { persistPaySkipPlan, planPaySkip, type PaySkipPlan } from "./pay-skip.ts";
import {
  createServiceClient,
  getSourceAccessMetadataById,
  sourcePriceAtoms,
} from "./source-registry.ts";

const TOLL_KIND = "toll";
const ARC_TESTNET_NETWORK = `eip155:${CHAIN_CONFIGS.arcTestnet.chain.id}`;

type AccessPaymentStatus = "paid" | "failed" | "skipped";

type PaymentRequired = {
  x402Version: number;
  metadata?: {
    source_id?: string;
    title?: string;
    abstract?: string;
    price_usdc_atoms?: string;
  };
  accepts: Array<{
    network: string;
    asset: string;
    amount: string;
    payTo: string;
    extra?: Record<string, unknown>;
  }>;
};

type PaidSourceResponse = {
  source_id: string;
  title: string;
  full_content?: string;
  payment?: {
    amount_usdc_atoms?: string;
    gateway_tx?: string | null;
  };
};

type AccessPaymentRow = {
  query_id: string;
  source_id: string;
  kind: string;
  amount_atoms: string | number;
  recipient_wallet: string;
  settlement_id: string | null;
  status: "reserved" | "paid" | "failed" | "skipped";
  error_message: string | null;
};

export type AcquireSourceResult = {
  source_id: string;
  title: string;
  amount_atoms: string;
  recipient_wallet: `0x${string}`;
  settlement_id: string | null;
  status: AccessPaymentStatus;
  idempotent: boolean;
  full_content_snippet?: string;
  error?: string;
};

export type AcquireResult = {
  query_id: string;
  query: string;
  plan: PaySkipPlan;
  access_cap_atoms: string;
  planned_access_spend_atoms: string;
  total_new_toll_spend_atoms: string;
  payments: AcquireSourceResult[];
  status: "complete" | "complete_with_failures" | "failed";
};

export type AcquireInput = {
  query: string;
  budget_atoms: string | number | bigint;
  base_url?: string;
  query_id?: string;
  buyer_private_key?: `0x${string}`;
  bad_endpoint_source_id?: string;
  onEvent?: (event: AcquireTraceEvent) => Promise<void> | void;
};

export type AcquireTraceEvent =
  | { type: "discovery"; candidate_count: number; source_ids: string[] }
  | { type: "pay_skip"; decisions: PaySkipPlan["candidates"]; final_pay_list: string[] }
  | { type: "acquire"; payment: AcquireSourceResult };

function decodeHeader<T>(header: string): T {
  return JSON.parse(Buffer.from(header, "base64").toString("utf-8")) as T;
}

function sourceUrl(baseUrl: string, sourceId: string, badEndpoint = false) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const suffix = badEndpoint ? "/bad-endpoint" : "";
  return `${cleanBase}/api/sources/${sourceId}${suffix}`;
}

function fullContentSnippet(content: string) {
  return content.replace(/\s+/g, " ").slice(0, 180);
}

export function acquireQueryId({
  query,
  budget_atoms,
  query_id,
}: Pick<AcquireInput, "query" | "budget_atoms" | "query_id">) {
  if (query_id) return query_id;

  const normalizedQuery = query.trim().replace(/\s+/g, " ").toLowerCase();
  const hash = createHash("sha256")
    .update(JSON.stringify({ query: normalizedQuery, budget_atoms: BigInt(budget_atoms).toString() }))
    .digest("hex")
    .slice(0, 24);

  return `qry_${hash}`;
}

async function inspectPaymentRequirement(url: string) {
  const response = await fetch(url, { method: "GET" });
  const header = response.headers.get("PAYMENT-REQUIRED");

  if (response.status !== 402 || !header) {
    throw new Error(`Expected 402 PAYMENT-REQUIRED from ${url}, got ${response.status}`);
  }

  const paymentRequired = decodeHeader<PaymentRequired>(header);
  const requirement = paymentRequired.accepts.find((accept) => {
    const extra = accept.extra;
    return (
      accept.network === ARC_TESTNET_NETWORK &&
      extra?.name === "GatewayWalletBatched" &&
      extra?.version === "1"
    );
  });

  if (!requirement) {
    throw new Error(`No Arc Gateway x402 requirement in 402 response from ${url}`);
  }

  return {
    amount_atoms: BigInt(requirement.amount),
    recipient_wallet: getAddress(requirement.payTo as `0x${string}`),
    raw: {
      x402Version: paymentRequired.x402Version,
      metadata: paymentRequired.metadata,
      requirement,
    },
  };
}

function selectedPlanDecisions(plan: PaySkipPlan) {
  const byId = new Map(plan.candidates.map((candidate) => [candidate.source_id, candidate]));
  return plan.final_pay_list.map((sourceId) => {
    const decision = byId.get(sourceId);
    if (!decision) {
      throw new Error(`Plan pay-list referenced missing candidate ${sourceId}.`);
    }
    return decision;
  });
}

async function getExistingPayment(queryId: string, sourceId: string) {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("access_payments")
    .select("query_id,source_id,kind,amount_atoms,recipient_wallet,settlement_id,status,error_message")
    .eq("query_id", queryId)
    .eq("source_id", sourceId)
    .eq("kind", TOLL_KIND)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read access payment: ${error.message}`);
  }

  return data as AccessPaymentRow | null;
}

async function reservePayment({
  queryId,
  sourceId,
  amount,
  recipient,
}: {
  queryId: string;
  sourceId: string;
  amount: bigint;
  recipient: `0x${string}`;
}) {
  const supabase = createServiceClient();
  const { error } = await supabase.from("access_payments").insert({
    query_id: queryId,
    source_id: sourceId,
    kind: TOLL_KIND,
    amount_atoms: amount.toString(),
    recipient_wallet: recipient,
    status: "reserved",
  });

  if (error) {
    throw new Error(`Failed to reserve access payment for ${sourceId}: ${error.message}`);
  }
}

async function updatePayment({
  queryId,
  sourceId,
  amount,
  recipient,
  status,
  settlementId,
  errorMessage,
  raw,
}: {
  queryId: string;
  sourceId: string;
  amount: bigint;
  recipient: `0x${string}`;
  status: "reserved" | "paid" | "failed" | "skipped";
  settlementId?: string | null;
  errorMessage?: string | null;
  raw?: Record<string, unknown>;
}) {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("access_payments")
    .update({
      amount_atoms: amount.toString(),
      recipient_wallet: recipient,
      settlement_id: settlementId ?? null,
      status,
      error_message: errorMessage ?? null,
      raw: raw ?? {},
      updated_at: new Date().toISOString(),
    })
    .eq("query_id", queryId)
    .eq("source_id", sourceId)
    .eq("kind", TOLL_KIND);

  if (error) {
    throw new Error(`Failed to update access payment for ${sourceId}: ${error.message}`);
  }
}

async function upsertQueryRun({
  queryId,
  query,
  budgetAtoms,
  plan,
  plannedAccessSpend,
  status,
}: {
  queryId: string;
  query: string;
  budgetAtoms: bigint;
  plan: PaySkipPlan;
  plannedAccessSpend: bigint;
  status: "acquiring" | "complete" | "complete_with_failures" | "failed";
}) {
  const supabase = createServiceClient();
  const split = plan.budget_split;
  const { error } = await supabase.from("query_runs").upsert(
    {
      query_id: queryId,
      query,
      budget_atoms: budgetAtoms.toString(),
      access_cap_atoms: split.access_cap_atoms,
      royalty_pool_atoms: split.royalty_pool_atoms,
      reserve_atoms: split.reserve_atoms,
      planned_access_spend_atoms: plannedAccessSpend.toString(),
      status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "query_id" },
  );

  if (error) {
    throw new Error(`Failed to upsert query run: ${error.message}`);
  }
}

function rowToIdempotentResult(row: AccessPaymentRow, title: string): AcquireSourceResult {
  return {
    source_id: row.source_id,
    title,
    amount_atoms: BigInt(row.amount_atoms).toString(),
    recipient_wallet: getAddress(row.recipient_wallet as `0x${string}`),
    settlement_id: row.settlement_id,
    status: "skipped",
    idempotent: true,
    error: `Existing ${row.status} toll record found; skipped to avoid double payment.`,
  };
}

export async function acquireSources(input: AcquireInput): Promise<AcquireResult> {
  const budgetAtoms = BigInt(input.budget_atoms);
  const baseUrl = input.base_url ?? process.env.BASE_URL ?? "http://localhost:3000";
  const queryId = acquireQueryId(input);
  const plan = await planPaySkip({ query: input.query, budget_atoms: budgetAtoms });
  const selected = selectedPlanDecisions(plan);
  const plannedAccessSpend = selected.reduce(
    (sum, decision) => sum + BigInt(decision.price_atoms),
    BigInt(0),
  );
  const accessCap = BigInt(plan.budget_split.access_cap_atoms);

  if (plannedAccessSpend > accessCap) {
    throw new Error("Pay/skip plan exceeds access cap before Acquire.");
  }

  await upsertQueryRun({
    queryId,
    query: input.query,
    budgetAtoms,
    plan,
    plannedAccessSpend,
    status: "acquiring",
  });
  await persistPaySkipPlan(queryId, plan);
  await input.onEvent?.({
    type: "discovery",
    candidate_count: plan.candidates.length,
    source_ids: plan.candidates.map((candidate) => candidate.source_id),
  });
  await input.onEvent?.({
    type: "pay_skip",
    decisions: plan.candidates,
    final_pay_list: plan.final_pay_list,
  });

  const buyerPrivateKey =
    input.buyer_private_key ?? (process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined);
  if (!buyerPrivateKey) {
    throw new Error("Missing BUYER_PRIVATE_KEY in environment.");
  }

  const buyer = new GatewayClient({
    chain: "arcTestnet",
    privateKey: buyerPrivateKey,
  });

  const payments: AcquireSourceResult[] = [];
  let newSpend = BigInt(0);

  for (const decision of selected) {
    const sourceId = decision.source_id;
    const metadata = await getSourceAccessMetadataById(sourceId);

    if (!metadata) {
      const result = {
        source_id: sourceId,
        title: decision.title,
        amount_atoms: decision.price_atoms,
        recipient_wallet: "0x0000000000000000000000000000000000000000",
        settlement_id: null,
        status: "failed",
        idempotent: false,
        error: "Source disappeared before Acquire.",
      } satisfies AcquireSourceResult;
      payments.push(result);
      await input.onEvent?.({ type: "acquire", payment: result });
      continue;
    }

    const metadataAmount = sourcePriceAtoms(metadata);
    const metadataRecipient = getAddress(metadata.author_wallet);
    const existing = await getExistingPayment(queryId, sourceId);

    if (existing) {
      const result = rowToIdempotentResult(existing, metadata.title);
      payments.push(result);
      await input.onEvent?.({ type: "acquire", payment: result });
      continue;
    }

    await reservePayment({
      queryId,
      sourceId,
      amount: metadataAmount,
      recipient: metadataRecipient,
    });

    let amount = metadataAmount;
    let recipient = metadataRecipient;
    let settlementId: string | null = null;
    let raw: Record<string, unknown> = {};

    try {
      const url = sourceUrl(
        baseUrl,
        sourceId,
        input.bad_endpoint_source_id === sourceId,
      );
      const requirement = await inspectPaymentRequirement(url);
      amount = requirement.amount_atoms;
      recipient = requirement.recipient_wallet;
      raw = { payment_requirement: requirement.raw };

      if (amount > OBOLUS_MAX_SOURCE_PAYMENT_ATOMS) {
        throw new Error(
          `Toll ${amount.toString()} exceeds per-source cap ${OBOLUS_MAX_SOURCE_PAYMENT_ATOMS.toString()}.`,
        );
      }

      if (newSpend + amount > accessCap) {
        throw new Error(
          `Toll would exceed access cap: ${newSpend.toString()} + ${amount.toString()} > ${accessCap.toString()}.`,
        );
      }

      await updatePayment({
        queryId,
        sourceId,
        amount,
        recipient,
        status: "reserved",
        raw,
      });

      const paid = await buyer.pay<PaidSourceResponse>(url);
      settlementId = paid.transaction || null;
      const paidAmount = paid.amount;
      newSpend += paidAmount;

      if (paid.status !== 200) {
        throw new Error(`Paid request returned status ${paid.status}.`);
      }

      if (paidAmount !== amount) {
        throw new Error(
          `Paid amount changed between preflight and settlement: ${amount.toString()} planned, ${paidAmount.toString()} paid.`,
        );
      }

      if (newSpend > accessCap) {
        throw new Error(
          `Access cap breached after settlement: ${newSpend.toString()} > ${accessCap.toString()}.`,
        );
      }

      const fullContent = paid.data.full_content;
      if (typeof fullContent !== "string" || !fullContent.trim()) {
        throw new Error("Paid response did not include full_content.");
      }

      await updatePayment({
        queryId,
        sourceId,
        amount: paidAmount,
        recipient,
        status: "paid",
        settlementId,
        raw: {
          ...raw,
          paid: {
            status: paid.status,
            amount_atoms: paidAmount.toString(),
            settlement_id: settlementId,
          },
        },
      });

      const result = {
        source_id: sourceId,
        title: metadata.title,
        amount_atoms: paidAmount.toString(),
        recipient_wallet: recipient,
        settlement_id: settlementId,
        status: "paid",
        idempotent: false,
        full_content_snippet: fullContentSnippet(fullContent),
      } satisfies AcquireSourceResult;
      payments.push(result);
      await input.onEvent?.({ type: "acquire", payment: result });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await updatePayment({
        queryId,
        sourceId,
        amount,
        recipient,
        status: "failed",
        settlementId,
        errorMessage: message,
        raw,
      });

      const result = {
        source_id: sourceId,
        title: metadata.title,
        amount_atoms: amount.toString(),
        recipient_wallet: recipient,
        settlement_id: settlementId,
        status: "failed",
        idempotent: false,
        error: message,
      } satisfies AcquireSourceResult;
      payments.push(result);
      await input.onEvent?.({ type: "acquire", payment: result });
    }
  }

  const failed = payments.some((payment) => payment.status === "failed");
  const status =
    payments.length === 0
      ? "complete"
      : failed
        ? "complete_with_failures"
        : "complete";

  await upsertQueryRun({
    queryId,
    query: input.query,
    budgetAtoms,
    plan,
    plannedAccessSpend,
    status,
  });

  return {
    query_id: queryId,
    query: input.query,
    plan,
    access_cap_atoms: accessCap.toString(),
    planned_access_spend_atoms: plannedAccessSpend.toString(),
    total_new_toll_spend_atoms: newSpend.toString(),
    payments,
    status,
  };
}
