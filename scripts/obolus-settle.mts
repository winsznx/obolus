import { getAddress } from "viem";
import { createClient } from "@supabase/supabase-js";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import {
  allQuotesVerified,
  computeContributionWeights,
  getQueryRunBudget,
  loadPaidSourceContents,
  loadPersistedSynthesis,
  persistSynthesisResult,
  verifyClaimAttributions,
} from "../lib/obolus/synthesize.ts";
import { settleRoyalties, type RoyaltySettlementResult } from "../lib/obolus/settle.ts";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";

const MAIN_QUERY_ID = "qry_5c178f87ef70c9e8f96057b9";
const UNGROUNDED_QUERY_ID = "qry_increment6_ungrounded_v1";
const FAILURE_QUERY_ID = "qry_increment6_failure_isolation_v1";

type BalanceSnapshot = Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>;
type BalanceMap = Record<string, BalanceSnapshot>;

const sourceAddresses = {
  "src-001": getSourceWalletAddress("src-001"),
  "src-002": getSourceWalletAddress("src-002"),
  "src-003": getSourceWalletAddress("src-003"),
};

async function persistVerifiedIncrement5MainArtifact() {
  const [run, paidSources] = await Promise.all([
    getQueryRunBudget(MAIN_QUERY_ID),
    loadPaidSourceContents(MAIN_QUERY_ID),
  ]);
  const paidSourceIds = paidSources.map((source) => source.source_id).sort();
  if (paidSourceIds.join(",") !== "src-001,src-002") {
    throw new Error(
      `Expected Increment 5 paid source set src-001,src-002; got ${paidSourceIds.join(",")}`,
    );
  }

  const answer =
    "Gasless USDC payments clear through an x402 handshake backed by EIP-3009 authorization. The server first returns HTTP 402 with a PAYMENT-REQUIRED header naming the price, asset, network, and recipient, then the client signs those terms offchain and retries with X-PAYMENT. A facilitator verifies the signature and the server serves the resource. Circle Gateway makes the sub-cent path economical by aggregating many signed authorizations into periodic onchain batches, while the buyer funds a Gateway balance once and pays from that balance afterward. EIP-3009 keeps the flow safe because the holder signs the transfer fields, validity window, and unique nonce, and that nonce plus time window prevents replay.";

  const verifiedClaims = verifyClaimAttributions(
    {
      claims: [
        {
          claim:
            "The server returns HTTP 402 with a PAYMENT-REQUIRED header naming the price, asset, network, and recipient.",
          supports: [
            {
              source_id: "src-001",
              quote:
                "A client requests a resource; the server returns 402 with a PAYMENT-REQUIRED header describing the price, asset, network, and recipient.",
            },
          ],
        },
        {
          claim:
            "The client signs an EIP-3009 authorization over those exact terms offchain and retries with X-PAYMENT.",
          supports: [
            {
              source_id: "src-001",
              quote:
                "The client signs an EIP-3009 TransferWithAuthorization over those exact terms — entirely offchain, no gas — and retries with the signed payload in an X-PAYMENT header.",
            },
          ],
        },
        {
          claim:
            "Circle Gateway aggregates many signed authorizations into periodic onchain batches so neither party pays per-transaction gas.",
          supports: [
            {
              source_id: "src-001",
              quote:
                "Circle Gateway makes this economical at sub-cent scale: rather than settling each payment onchain, it aggregates many signed authorizations and commits them in periodic onchain batches, so neither party pays per-transaction gas.",
            },
          ],
        },
        {
          claim:
            "EIP-3009 has the holder sign from, to, value, a validity window, and a unique nonce.",
          supports: [
            {
              source_id: "src-002",
              quote:
                "The holder signs a typed message — from, to, value, a validity window (validAfter/validBefore), and a unique nonce —",
            },
          ],
        },
        {
          claim:
            "The EIP-3009 nonce is single-use and the validity window bounds execution, preventing replay.",
          supports: [
            {
              source_id: "src-002",
              quote:
                "The nonce makes each authorization single-use: once consumed it cannot be replayed. The validity window bounds when it can land.",
            },
          ],
        },
      ],
    },
    paidSources,
  );

  if (!allQuotesVerified(verifiedClaims)) {
    throw new Error("Locked Increment 5 artifact failed the substring integrity gate.");
  }

  const weights = computeContributionWeights({
    paidSources,
    verifiedClaims,
    royaltyPoolAtoms: BigInt(run.royalty_pool_atoms),
  });
  const split = Object.fromEntries(weights.map((weight) => [weight.source_id, weight.royalty_atoms]));
  if (split["src-001"] !== "1080" || split["src-002"] !== "720") {
    throw new Error(`Expected 1080/720 royalty split; got ${JSON.stringify(split)}`);
  }

  await persistSynthesisResult({
    queryId: MAIN_QUERY_ID,
    answer,
    verifiedClaims,
    weights,
  });
}

function supabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

async function snapshotBalances(addresses: Record<string, `0x${string}`>) {
  const entries = await Promise.all(
    Object.entries(addresses).map(async ([id, address]) => [
      id,
      await getGatewayBalanceSnapshot(address),
    ] as const),
  );
  return Object.fromEntries(entries) as BalanceMap;
}

function delta(before: BalanceSnapshot, after: BalanceSnapshot, field: "available_atoms" | "credit_total_atoms") {
  return (BigInt(after[field]) - BigInt(before[field])).toString();
}

async function waitForRoyaltyDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  expectedPayments,
}: {
  buyer: `0x${string}`;
  buyerBefore: BalanceSnapshot;
  sellerBefore: BalanceMap;
  expectedPayments: RoyaltySettlementResult[];
}) {
  const expectedTotal = expectedPayments.reduce(
    (sum, payment) => sum + BigInt(payment.amount_atoms),
    BigInt(0),
  );
  let buyerAfter = await getGatewayBalanceSnapshot(buyer);
  let sellerAfter = await snapshotBalances(sourceAddresses);

  for (let attempt = 0; attempt < 36; attempt += 1) {
    const buyerDebit = BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms);
    const sellerCredits = expectedPayments.every((payment) => {
      const before = sellerBefore[payment.source_id];
      const after = sellerAfter[payment.source_id];
      if (!before || !after) return false;
      return BigInt(after.credit_total_atoms) - BigInt(before.credit_total_atoms) >= BigInt(payment.amount_atoms);
    });

    if (buyerDebit >= expectedTotal && sellerCredits) {
      return { buyerAfter, sellerAfter };
    }

    await new Promise((resolve) => setTimeout(resolve, 5_000));
    buyerAfter = await getGatewayBalanceSnapshot(buyer);
    sellerAfter = await snapshotBalances(sourceAddresses);
  }

  return { buyerAfter, sellerAfter };
}

function royaltySummary(royalty: RoyaltySettlementResult) {
  return {
    source_id: royalty.source_id,
    status: royalty.status,
    idempotent: royalty.idempotent,
    royalty_atoms: royalty.amount_atoms,
    recipient_wallet: royalty.recipient_wallet,
    circle_settlement_id: royalty.settlement_id,
    error: royalty.error,
  };
}

function balanceProof({
  buyerBefore,
  buyerAfter,
  sellerBefore,
  sellerAfter,
  paid,
}: {
  buyerBefore: BalanceSnapshot;
  buyerAfter: BalanceSnapshot;
  sellerBefore: BalanceMap;
  sellerAfter: BalanceMap;
  paid: RoyaltySettlementResult[];
}) {
  const expectedDebit = paid.reduce((sum, payment) => sum + BigInt(payment.amount_atoms), BigInt(0));
  return {
    buyer: {
      address: buyerBefore.address,
      before_available_atoms: buyerBefore.available_atoms,
      after_available_atoms: buyerAfter.available_atoms,
      debit_atoms: (BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms)).toString(),
      expected_debit_atoms: expectedDebit.toString(),
    },
    sellers: paid.map((payment) => {
      const before = sellerBefore[payment.source_id];
      const after = sellerAfter[payment.source_id];
      return {
        source_id: payment.source_id,
        recipient_wallet: payment.recipient_wallet,
        before_credit_total_atoms: before.credit_total_atoms,
        after_credit_total_atoms: after.credit_total_atoms,
        credited_atoms: delta(before, after, "credit_total_atoms"),
        expected_credit_atoms: payment.amount_atoms,
      };
    }),
    zero_weight_source: {
      source_id: "src-003",
      recipient_wallet: sourceAddresses["src-003"],
      before_credit_total_atoms: sellerBefore["src-003"].credit_total_atoms,
      after_credit_total_atoms: sellerAfter["src-003"].credit_total_atoms,
      credited_atoms: delta(sellerBefore["src-003"], sellerAfter["src-003"], "credit_total_atoms"),
      expected_credit_atoms: "0",
    },
  };
}

async function upsertUngroundedFixture() {
  const s = supabase();
  const { error: runError } = await s.from("query_runs").upsert(
    {
      query_id: UNGROUNDED_QUERY_ID,
      query: "ungrounded royalty fixture",
      budget_atoms: "3000",
      access_cap_atoms: "900",
      royalty_pool_atoms: "1800",
      reserve_atoms: "300",
      planned_access_spend_atoms: "0",
      status: "complete",
    },
    { onConflict: "query_id" },
  );
  if (runError) throw runError;

  const { error: synthesisError } = await s.from("query_syntheses").upsert(
    {
      query_id: UNGROUNDED_QUERY_ID,
      answer: "No answer was grounded in paid source content.",
      claims: [],
      all_quotes_verified: true,
    },
    { onConflict: "query_id" },
  );
  if (synthesisError) throw synthesisError;

  const rows = ["src-001", "src-002"].map((sourceId) => ({
    query_id: UNGROUNDED_QUERY_ID,
    source_id: sourceId,
    verified_claim_credit_units: "0",
    weight: "0.000000",
    royalty_atoms: "0",
  }));
  const { error: weightError } = await s
    .from("source_contribution_weights")
    .upsert(rows, { onConflict: "query_id,source_id" });
  if (weightError) throw weightError;
}

async function upsertFailureFixture() {
  const s = supabase();
  const { error: runError } = await s.from("query_runs").upsert(
    {
      query_id: FAILURE_QUERY_ID,
      query: "royalty failure isolation fixture",
      budget_atoms: "500",
      access_cap_atoms: "150",
      royalty_pool_atoms: "300",
      reserve_atoms: "50",
      planned_access_spend_atoms: "0",
      status: "complete",
    },
    { onConflict: "query_id" },
  );
  if (runError) throw runError;

  const { error: synthesisError } = await s.from("query_syntheses").upsert(
    {
      query_id: FAILURE_QUERY_ID,
      answer: "Fixture answer for royalty failure isolation.",
      claims: [
        {
          claim: "Fixture claim for src-001.",
          supports: [{ source_id: "src-001", quote: "x402 turns the dormant HTTP 402 Payment Required status into a working settlement layer." }],
          rejected_supports: [],
        },
        {
          claim: "Fixture claim for src-002.",
          supports: [{ source_id: "src-002", quote: "EIP-3009 defines TransferWithAuthorization" }],
          rejected_supports: [],
        },
      ],
      all_quotes_verified: true,
    },
    { onConflict: "query_id" },
  );
  if (synthesisError) throw synthesisError;

  const { error: weightError } = await s.from("source_contribution_weights").upsert(
    [
      {
        query_id: FAILURE_QUERY_ID,
        source_id: "src-001",
        verified_claim_credit_units: "1000000",
        weight: "0.333333",
        royalty_atoms: "100",
      },
      {
        query_id: FAILURE_QUERY_ID,
        source_id: "src-002",
        verified_claim_credit_units: "2000000",
        weight: "0.666667",
        royalty_atoms: "200",
      },
    ],
    { onConflict: "query_id,source_id" },
  );
  if (weightError) throw weightError;
}

const buyerAddress = process.env.BUYER_ADDRESS;
if (!buyerAddress) {
  throw new Error("Missing BUYER_ADDRESS.");
}

const buyer = getAddress(buyerAddress as `0x${string}`);
await persistVerifiedIncrement5MainArtifact();
const persisted = await loadPersistedSynthesis(MAIN_QUERY_ID);

console.log("Attribution these royalty payments rest on:");
console.log(
  JSON.stringify(
    {
      answer: persisted.answer,
      claims: persisted.claims.map((claim) => ({
        claim: claim.claim,
        supports: claim.supports.map((support) => ({
          source_id: support.source_id,
          verbatim_quote: support.quote,
        })),
      })),
      weights: persisted.weights,
    },
    null,
    2,
  ),
);

const buyerBefore = await getGatewayBalanceSnapshot(buyer);
const sellerBefore = await snapshotBalances(sourceAddresses);
const main = await settleRoyalties({ query_id: MAIN_QUERY_ID });
const paidMain = main.royalties.filter((royalty) => royalty.status === "paid" && !royalty.idempotent);
const mainAfter = await waitForRoyaltyDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  expectedPayments: paidMain,
});

console.log("Main SETTLE proof:");
console.log(
  JSON.stringify(
    {
      status: main.status,
      royalty_pool_atoms: main.royalty_pool_atoms,
      total_new_royalty_spend_atoms: main.total_new_royalty_spend_atoms,
      royalties: main.royalties.map(royaltySummary),
      balance_proof: balanceProof({
        buyerBefore,
        buyerAfter: mainAfter.buyerAfter,
        sellerBefore,
        sellerAfter: mainAfter.sellerAfter,
        paid: paidMain,
      }),
    },
    null,
    2,
  ),
);

const rerunBuyerBefore = await getGatewayBalanceSnapshot(buyer);
const rerunSellerBefore = await snapshotBalances(sourceAddresses);
const rerun = await settleRoyalties({ query_id: MAIN_QUERY_ID });
const rerunBuyerAfter = await getGatewayBalanceSnapshot(buyer);
const rerunSellerAfter = await snapshotBalances(sourceAddresses);

console.log("Idempotent SETTLE rerun proof:");
console.log(
  JSON.stringify(
    {
      status: rerun.status,
      total_new_royalty_spend_atoms: rerun.total_new_royalty_spend_atoms,
      royalties: rerun.royalties.map(royaltySummary),
      balance_proof: balanceProof({
        buyerBefore: rerunBuyerBefore,
        buyerAfter: rerunBuyerAfter,
        sellerBefore: rerunSellerBefore,
        sellerAfter: rerunSellerAfter,
        paid: rerun.royalties.filter((royalty) => royalty.status === "paid" && !royalty.idempotent),
      }),
    },
    null,
    2,
  ),
);

await upsertUngroundedFixture();
const ungroundedBuyerBefore = await getGatewayBalanceSnapshot(buyer);
const ungrounded = await settleRoyalties({ query_id: UNGROUNDED_QUERY_ID });
const ungroundedBuyerAfter = await getGatewayBalanceSnapshot(buyer);

console.log("All-ungrounded proof:");
console.log(
  JSON.stringify(
    {
      query_id: UNGROUNDED_QUERY_ID,
      status: ungrounded.status,
      royalty_pool_atoms: ungrounded.royalty_pool_atoms,
      total_new_royalty_spend_atoms: ungrounded.total_new_royalty_spend_atoms,
      buyer_debit_atoms: (
        BigInt(ungroundedBuyerBefore.available_atoms) - BigInt(ungroundedBuyerAfter.available_atoms)
      ).toString(),
      weights: ungrounded.weights,
    },
    null,
    2,
  ),
);

await upsertFailureFixture();
const failureBuyerBefore = await getGatewayBalanceSnapshot(buyer);
const failureSellerBefore = await snapshotBalances(sourceAddresses);
const failure = await settleRoyalties({
  query_id: FAILURE_QUERY_ID,
  bad_endpoint_source_id: "src-001",
});
const paidFailure = failure.royalties.filter((royalty) => royalty.status === "paid" && !royalty.idempotent);
const failureAfter = await waitForRoyaltyDeltas({
  buyer,
  buyerBefore: failureBuyerBefore,
  sellerBefore: failureSellerBefore,
  expectedPayments: paidFailure,
});

console.log("Failure isolation proof:");
console.log(
  JSON.stringify(
    {
      query_id: FAILURE_QUERY_ID,
      bad_endpoint_source_id: "src-001",
      status: failure.status,
      total_new_royalty_spend_atoms: failure.total_new_royalty_spend_atoms,
      royalties: failure.royalties.map(royaltySummary),
      balance_proof: balanceProof({
        buyerBefore: failureBuyerBefore,
        buyerAfter: failureAfter.buyerAfter,
        sellerBefore: failureSellerBefore,
        sellerAfter: failureAfter.sellerAfter,
        paid: paidFailure,
      }),
    },
    null,
    2,
  ),
);
