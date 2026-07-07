import { GatewayClient, CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { getAddress } from "viem";
import { OBOLUS_MAX_SOURCE_PAYMENT_ATOMS } from "./source-data.ts";
import { createServiceClient, getSourceAccessMetadataById } from "./source-registry.ts";
import {
  getQueryRunBudget,
  loadPersistedSynthesis,
  type ContributionWeight,
} from "./synthesize.ts";

const PAYMENT_KIND = "royalty";
const ARC_TESTNET_NETWORK = `eip155:${CHAIN_CONFIGS.arcTestnet.chain.id}`;

type PaymentRequired = {
  x402Version: number;
  metadata?: Record<string, unknown>;
  accepts: Array<{
    network: string;
    asset: string;
    amount: string;
    payTo: string;
    extra?: Record<string, unknown>;
  }>;
};

type CitationLicenseReceipt = {
  kind: "citation-license";
  query_id: string;
  source_id: string;
  royalty_atoms: string;
  recipient_wallet: `0x${string}`;
  settlement_id?: string | null;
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

export type RoyaltySettlementResult = {
  source_id: string;
  title: string;
  amount_atoms: string;
  recipient_wallet: `0x${string}`;
  settlement_id: string | null;
  status: "paid" | "failed" | "skipped";
  idempotent: boolean;
  error?: string;
};

export type SettleResult = {
  query_id: string;
  royalty_pool_atoms: string;
  total_new_royalty_spend_atoms: string;
  royalties: RoyaltySettlementResult[];
  status: "complete" | "complete_with_failures" | "no_royalties";
  answer: string;
  claims: Array<{
    claim: string;
    supports: Array<{ source_id: string; quote: string }>;
  }>;
  weights: ContributionWeight[];
};

function decodeHeader<T>(header: string): T {
  return JSON.parse(Buffer.from(header, "base64").toString("utf-8")) as T;
}

function licenseUrl(baseUrl: string, queryId: string, sourceId: string, badEndpoint = false) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const suffix = badEndpoint ? "/bad-endpoint" : "";
  return `${cleanBase}/api/sources/${sourceId}/citation-license${suffix}?query_id=${encodeURIComponent(queryId)}`;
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

async function getExistingRoyalty(queryId: string, sourceId: string) {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("access_payments")
    .select("query_id,source_id,kind,amount_atoms,recipient_wallet,settlement_id,status,error_message")
    .eq("query_id", queryId)
    .eq("source_id", sourceId)
    .eq("kind", PAYMENT_KIND)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read royalty payment: ${error.message}`);
  }

  return data as AccessPaymentRow | null;
}

async function insertRoyaltyReservation({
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
    kind: PAYMENT_KIND,
    amount_atoms: amount.toString(),
    recipient_wallet: recipient,
    status: "reserved",
  });

  if (error) {
    throw new Error(`Failed to reserve royalty for ${sourceId}: ${error.message}`);
  }
}

async function updateRoyaltyPayment({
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
  status: "reserved" | "paid" | "failed";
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
    .eq("kind", PAYMENT_KIND);

  if (error) {
    throw new Error(`Failed to update royalty for ${sourceId}: ${error.message}`);
  }
}

function idempotentResult(row: AccessPaymentRow, title: string): RoyaltySettlementResult {
  return {
    source_id: row.source_id,
    title,
    amount_atoms: BigInt(row.amount_atoms).toString(),
    recipient_wallet: getAddress(row.recipient_wallet as `0x${string}`),
    settlement_id: row.settlement_id,
    status: "skipped",
    idempotent: true,
    error: `Existing ${row.status} royalty record found; skipped to avoid double payment.`,
  };
}

function claimSummary(claims: Awaited<ReturnType<typeof loadPersistedSynthesis>>["claims"]) {
  return claims.map((claim) => ({
    claim: claim.claim,
    supports: claim.supports.map((support) => ({
      source_id: support.source_id,
      quote: support.quote,
    })),
  }));
}

export async function settleRoyalties({
  query_id,
  base_url,
  buyer_private_key,
  bad_endpoint_source_id,
  onEvent,
}: {
  query_id: string;
  base_url?: string;
  buyer_private_key?: `0x${string}`;
  bad_endpoint_source_id?: string;
  onEvent?: (event: RoyaltySettlementResult) => Promise<void> | void;
}): Promise<SettleResult> {
  const [run, persisted] = await Promise.all([
    getQueryRunBudget(query_id),
    loadPersistedSynthesis(query_id),
  ]);
  const royaltyPool = BigInt(run.royalty_pool_atoms);
  const positiveWeights = persisted.weights
    .filter((weight) => BigInt(weight.royalty_atoms) > BigInt(0))
    .sort((a, b) => {
      const delta = BigInt(b.royalty_atoms) - BigInt(a.royalty_atoms);
      if (delta !== BigInt(0)) return delta > BigInt(0) ? 1 : -1;
      return a.source_id.localeCompare(b.source_id);
    });
  const plannedTotal = positiveWeights.reduce(
    (sum, weight) => sum + BigInt(weight.royalty_atoms),
    BigInt(0),
  );

  if (plannedTotal > royaltyPool) {
    throw new Error(
      `Persisted royalty split exceeds pool: ${plannedTotal.toString()} > ${royaltyPool.toString()}`,
    );
  }

  if (plannedTotal === BigInt(0)) {
    return {
      query_id,
      royalty_pool_atoms: royaltyPool.toString(),
      total_new_royalty_spend_atoms: "0",
      royalties: [],
      status: "no_royalties",
      answer: persisted.answer,
      claims: claimSummary(persisted.claims),
      weights: persisted.weights,
    };
  }

  if (plannedTotal !== royaltyPool) {
    throw new Error(
      `Persisted positive royalty split does not conserve pool: ${plannedTotal.toString()} != ${royaltyPool.toString()}`,
    );
  }

  const buyerPrivateKey =
    buyer_private_key ?? (process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined);
  if (!buyerPrivateKey) {
    throw new Error("Missing BUYER_PRIVATE_KEY in environment.");
  }

  const buyer = new GatewayClient({
    chain: "arcTestnet",
    privateKey: buyerPrivateKey,
  });
  const baseUrl = base_url ?? process.env.BASE_URL ?? "http://localhost:3000";
  const royalties: RoyaltySettlementResult[] = [];
  let newSpend = BigInt(0);

  for (const weight of positiveWeights) {
    const source = await getSourceAccessMetadataById(weight.source_id);
    if (!source) {
      const result = {
        source_id: weight.source_id,
        title: weight.title,
        amount_atoms: weight.royalty_atoms,
        recipient_wallet: "0x0000000000000000000000000000000000000000",
        settlement_id: null,
        status: "failed",
        idempotent: false,
        error: "Source disappeared before royalty settlement.",
      } satisfies RoyaltySettlementResult;
      royalties.push(result);
      await onEvent?.(result);
      continue;
    }

    const amount = BigInt(weight.royalty_atoms);
    const recipient = getAddress(source.author_wallet);
    const existing = await getExistingRoyalty(query_id, weight.source_id);

    if (existing) {
      const result = idempotentResult(existing, source.title);
      royalties.push(result);
      await onEvent?.(result);
      continue;
    }

    await insertRoyaltyReservation({
      queryId: query_id,
      sourceId: weight.source_id,
      amount,
      recipient,
    });

    let settlementId: string | null = null;
    let raw: Record<string, unknown> = {};

    try {
      if (amount > OBOLUS_MAX_SOURCE_PAYMENT_ATOMS) {
        throw new Error(
          `Royalty ${amount.toString()} exceeds per-payment cap ${OBOLUS_MAX_SOURCE_PAYMENT_ATOMS.toString()}`,
        );
      }

      if (newSpend + amount > royaltyPool) {
        throw new Error(
          `Royalty would exceed pool: ${newSpend.toString()} + ${amount.toString()} > ${royaltyPool.toString()}`,
        );
      }

      const url = licenseUrl(
        baseUrl,
        query_id,
        weight.source_id,
        bad_endpoint_source_id === weight.source_id,
      );
      const requirement = await inspectPaymentRequirement(url);
      raw = { payment_requirement: requirement.raw };

      if (requirement.amount_atoms !== amount) {
        throw new Error(
          `Citation-license 402 amount mismatch: persisted ${amount.toString()}, endpoint ${requirement.amount_atoms.toString()}`,
        );
      }

      if (requirement.recipient_wallet.toLowerCase() !== recipient.toLowerCase()) {
        throw new Error(
          `Citation-license recipient mismatch: persisted ${recipient}, endpoint ${requirement.recipient_wallet}`,
        );
      }

      await updateRoyaltyPayment({
        queryId: query_id,
        sourceId: weight.source_id,
        amount,
        recipient,
        status: "reserved",
        raw,
      });

      const paid = await buyer.pay<CitationLicenseReceipt>(url);
      settlementId = paid.transaction || null;

      if (paid.status !== 200) {
        throw new Error(`Royalty payment returned status ${paid.status}.`);
      }

      if (paid.amount !== amount) {
        throw new Error(
          `Paid royalty amount mismatch: persisted ${amount.toString()}, paid ${paid.amount.toString()}`,
        );
      }

      newSpend += paid.amount;

      if (newSpend > royaltyPool) {
        throw new Error(
          `Royalty pool breached after settlement: ${newSpend.toString()} > ${royaltyPool.toString()}`,
        );
      }

      await updateRoyaltyPayment({
        queryId: query_id,
        sourceId: weight.source_id,
        amount: paid.amount,
        recipient,
        status: "paid",
        settlementId,
        raw: {
          ...raw,
          paid: {
            status: paid.status,
            amount_atoms: paid.amount.toString(),
            settlement_id: settlementId,
            receipt: paid.data,
          },
        },
      });

      const result = {
        source_id: weight.source_id,
        title: source.title,
        amount_atoms: paid.amount.toString(),
        recipient_wallet: recipient,
        settlement_id: settlementId,
        status: "paid",
        idempotent: false,
      } satisfies RoyaltySettlementResult;
      royalties.push(result);
      await onEvent?.(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await updateRoyaltyPayment({
        queryId: query_id,
        sourceId: weight.source_id,
        amount,
        recipient,
        status: "failed",
        settlementId,
        errorMessage: message,
        raw,
      });

      const result = {
        source_id: weight.source_id,
        title: source.title,
        amount_atoms: amount.toString(),
        recipient_wallet: recipient,
        settlement_id: settlementId,
        status: "failed",
        idempotent: false,
        error: message,
      } satisfies RoyaltySettlementResult;
      royalties.push(result);
      await onEvent?.(result);
    }
  }

  const failed = royalties.some((royalty) => royalty.status === "failed");

  return {
    query_id,
    royalty_pool_atoms: royaltyPool.toString(),
    total_new_royalty_spend_atoms: newSpend.toString(),
    royalties,
    status: failed ? "complete_with_failures" : "complete",
    answer: persisted.answer,
    claims: claimSummary(persisted.claims),
    weights: persisted.weights,
  };
}
