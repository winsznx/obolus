import { BatchFacilitatorClient } from "@circle-fin/x402-batching/server";
import { CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { atomsToUsdc } from "@/lib/obolus/money";
import {
  getSourceById,
  sourcePriceAtoms,
  type ObolusSource,
} from "@/lib/obolus/source-registry";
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

function buildRequirements(source: ObolusSource) {
  const amount = sourcePriceAtoms(source);

  if (amount > OBOLUS_MAX_SOURCE_PAYMENT_ATOMS) {
    throw new Error(
      `Source price ${amount.toString()} exceeds single-payment cap ${OBOLUS_MAX_SOURCE_PAYMENT_ATOMS.toString()}`,
    );
  }

  return {
    scheme: "exact" as const,
    network: ARC_TESTNET_NETWORK,
    asset: arcTestnet.usdc,
    amount: amount.toString(),
    payTo: getAddress(source.author_wallet),
    maxTimeoutSeconds: GATEWAY_PAYMENT_MAX_TIMEOUT_SECONDS,
    extra: {
      name: "GatewayWalletBatched",
      version: "1",
      verifyingContract: arcTestnet.gatewayWallet,
    },
  };
}

function paymentHeader(req: NextRequest) {
  return req.headers.get("x-payment") ?? req.headers.get("payment-signature");
}

function sourceMetadata(source: ObolusSource) {
  const amount = sourcePriceAtoms(source);

  return {
    source_id: source.source_id,
    title: source.title,
    abstract: source.abstract,
    tags: source.tags,
    source_url: source.source_url,
    source_kind: source.source_kind,
    chunk_count: source.chunk_count,
    price_usdc_atoms: amount.toString(),
    price_usdc: atomsToUsdc(amount),
    author_wallet: getAddress(source.author_wallet),
  };
}

function paymentRequiredResponse(req: NextRequest, source: ObolusSource) {
  const metadata = sourceMetadata(source);
  const paymentRequired = {
    x402Version: 2,
    resource: {
      url: req.url,
      description: source.title,
      mimeType: "application/json",
    },
    metadata,
    accepts: [buildRequirements(source)],
  };

  return NextResponse.json(
    {
      error: "Payment required",
      metadata,
    },
    {
      status: 402,
      headers: {
        "PAYMENT-REQUIRED": Buffer.from(
          JSON.stringify(paymentRequired),
        ).toString("base64"),
      },
    },
  );
}

async function recordPayment({
  source,
  payer,
  network,
  transaction,
  settleResult,
}: {
  source: ObolusSource;
  payer: string;
  network: string;
  transaction: string | null;
  settleResult: unknown;
}) {
  const supabase = (await import("@/lib/obolus/source-registry")).createServiceClient();
  const amount = sourcePriceAtoms(source);

  const { error } = await supabase.from("payment_events").insert({
    endpoint: `/api/sources/${source.source_id}`,
    payer,
    amount_usdc: atomsToUsdc(amount),
    network,
    gateway_tx: transaction,
    raw: { source_id: source.source_id, settleResult },
  });

  if (error) {
    console.error("Failed to record source payment event:", error.message);
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ sourceId: string }> },
) {
  const { sourceId } = await params;
  const source = await getSourceById(sourceId);

  if (!source) {
    return NextResponse.json({ error: "Source not found" }, { status: 404 });
  }

  const header = paymentHeader(req);
  const requirements = buildRequirements(source);

  if (!header) {
    return paymentRequiredResponse(req, source);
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

    await recordPayment({
      source,
      payer,
      network: requirements.network,
      transaction,
      settleResult,
    });

    const response = NextResponse.json({
      source_id: source.source_id,
      title: source.title,
      source_url: source.source_url,
      source_kind: source.source_kind,
      chunk_count: source.chunk_count,
      full_content: source.full_content,
      payment: {
        amount_usdc_atoms: requirements.amount,
        amount_usdc: atomsToUsdc(BigInt(requirements.amount)),
        network: requirements.network,
        payer,
        gateway_tx: transaction,
      },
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
    console.error("[obolus:x402] Payment processing error:", message);
    return NextResponse.json(
      { error: "Payment processing error", message },
      { status: 500 },
    );
  }
}
