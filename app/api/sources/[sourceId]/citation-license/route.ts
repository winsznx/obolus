import { BatchFacilitatorClient } from "@circle-fin/x402-batching/server";
import { CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { atomsToUsdc } from "@/lib/obolus/money";
import { createServiceClient, getSourceAccessMetadataById } from "@/lib/obolus/source-registry";
import { OBOLUS_MAX_SOURCE_PAYMENT_ATOMS } from "@/lib/obolus/source-data";

const facilitator = new BatchFacilitatorClient();
const arcTestnet = CHAIN_CONFIGS.arcTestnet;
const ARC_TESTNET_NETWORK = `eip155:${arcTestnet.chain.id}`;
const GATEWAY_PAYMENT_MAX_TIMEOUT_SECONDS = 1209600;

type PaymentPayload = {
  x402Version: number;
  resource?: { url: string; description: string; mimeType: string };
  accepted?: Record<string, unknown>;
  payload: Record<string, unknown>;
  extensions?: Record<string, unknown>;
};

type RoyaltyRequirement = {
  query_id: string;
  source_id: string;
  amount_atoms: bigint;
  weight: string;
  verified_claim_credit_units: string;
  recipient_wallet: `0x${string}`;
  title: string;
};

function paymentHeader(req: NextRequest) {
  return req.headers.get("x-payment") ?? req.headers.get("payment-signature");
}

async function getRoyaltyRequirement(
  queryId: string,
  sourceId: string,
): Promise<RoyaltyRequirement | null> {
  const [source, weight] = await Promise.all([
    getSourceAccessMetadataById(sourceId),
    (async () => {
      const supabase = createServiceClient();
      const { data, error } = await supabase
        .from("source_contribution_weights")
        .select("source_id,verified_claim_credit_units,weight,royalty_atoms")
        .eq("query_id", queryId)
        .eq("source_id", sourceId)
        .maybeSingle();

      if (error) {
        throw new Error(`Failed to load royalty weight: ${error.message}`);
      }

      return data as {
        source_id: string;
        verified_claim_credit_units: string | number;
        weight: string;
        royalty_atoms: string | number;
      } | null;
    })(),
  ]);

  if (!source || !weight) return null;

  const amount = BigInt(weight.royalty_atoms);
  return {
    query_id: queryId,
    source_id: sourceId,
    amount_atoms: amount,
    weight: weight.weight,
    verified_claim_credit_units: BigInt(weight.verified_claim_credit_units).toString(),
    recipient_wallet: getAddress(source.author_wallet),
    title: source.title,
  };
}

function buildRequirements(royalty: RoyaltyRequirement) {
  if (royalty.amount_atoms <= BigInt(0)) {
    throw new Error("Citation-license royalty amount must be positive.");
  }

  if (royalty.amount_atoms > OBOLUS_MAX_SOURCE_PAYMENT_ATOMS) {
    throw new Error(
      `Royalty ${royalty.amount_atoms.toString()} exceeds single-payment cap ${OBOLUS_MAX_SOURCE_PAYMENT_ATOMS.toString()}`,
    );
  }

  return {
    scheme: "exact" as const,
    network: ARC_TESTNET_NETWORK,
    asset: arcTestnet.usdc,
    amount: royalty.amount_atoms.toString(),
    payTo: royalty.recipient_wallet,
    maxTimeoutSeconds: GATEWAY_PAYMENT_MAX_TIMEOUT_SECONDS,
    extra: {
      name: "GatewayWalletBatched",
      version: "1",
      verifyingContract: arcTestnet.gatewayWallet,
    },
  };
}

function paymentRequiredResponse(req: NextRequest, royalty: RoyaltyRequirement) {
  const metadata = {
    kind: "citation-license",
    query_id: royalty.query_id,
    source_id: royalty.source_id,
    title: royalty.title,
    royalty_atoms: royalty.amount_atoms.toString(),
    royalty_usdc: atomsToUsdc(royalty.amount_atoms),
    weight: royalty.weight,
    verified_claim_credit_units: royalty.verified_claim_credit_units,
    recipient_wallet: royalty.recipient_wallet,
  };

  const paymentRequired = {
    x402Version: 2,
    resource: {
      url: req.url,
      description: `Citation license for ${royalty.title}`,
      mimeType: "application/json",
    },
    metadata,
    accepts: [buildRequirements(royalty)],
  };

  return NextResponse.json(
    {
      error: "Payment required",
      metadata,
    },
    {
      status: 402,
      headers: {
        "PAYMENT-REQUIRED": Buffer.from(JSON.stringify(paymentRequired)).toString("base64"),
      },
    },
  );
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ sourceId: string }> },
) {
  const { sourceId } = await params;
  const queryId = req.nextUrl.searchParams.get("query_id");

  if (!queryId) {
    return NextResponse.json({ error: "Missing query_id" }, { status: 400 });
  }

  const royalty = await getRoyaltyRequirement(queryId, sourceId);
  if (!royalty) {
    return NextResponse.json({ error: "Royalty not found" }, { status: 404 });
  }

  if (royalty.amount_atoms <= BigInt(0)) {
    return NextResponse.json(
      {
        error: "No royalty due",
        query_id: queryId,
        source_id: sourceId,
        royalty_atoms: "0",
      },
      { status: 200 },
    );
  }

  const header = paymentHeader(req);
  const requirements = buildRequirements(royalty);

  if (!header) {
    return paymentRequiredResponse(req, royalty);
  }

  try {
    const payload = JSON.parse(
      Buffer.from(header, "base64").toString("utf-8"),
    ) as PaymentPayload;

    const verifyResult = await facilitator.verify(payload, requirements);

    if (!verifyResult.isValid) {
      return NextResponse.json(
        {
          error: "Payment verification failed",
          reason: verifyResult.invalidReason,
        },
        { status: 402 },
      );
    }

    const settleResult = await facilitator.settle(payload, requirements);

    if (!settleResult.success) {
      return NextResponse.json(
        {
          error: "Payment settlement failed",
          reason: settleResult.errorReason,
        },
        { status: 402 },
      );
    }

    const payer = settleResult.payer ?? verifyResult.payer ?? "unknown";
    const transaction = settleResult.transaction ?? null;

    const response = NextResponse.json({
      kind: "citation-license",
      query_id: queryId,
      source_id: sourceId,
      title: royalty.title,
      royalty_atoms: royalty.amount_atoms.toString(),
      royalty_usdc: atomsToUsdc(royalty.amount_atoms),
      recipient_wallet: royalty.recipient_wallet,
      weight: royalty.weight,
      payer,
      settlement_id: transaction,
    });

    const paymentResponse = Buffer.from(
      JSON.stringify({
        success: true,
        transaction,
        network: requirements.network,
        payer,
      }),
    ).toString("base64");

    response.headers.set("PAYMENT-RESPONSE", paymentResponse);
    response.headers.set("X-PAYMENT-RESPONSE", paymentResponse);

    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[obolus:citation-license] Payment processing error:", message);
    return NextResponse.json(
      { error: "Payment processing error", message },
      { status: 500 },
    );
  }
}
