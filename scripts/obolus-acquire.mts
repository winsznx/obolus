import { getAddress } from "viem";
import {
  acquireQueryId,
  acquireSources,
  type AcquireSourceResult,
} from "../lib/obolus/acquire.ts";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import { OBOLUS_SOURCE_SEEDS } from "../lib/obolus/source-data.ts";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";

const QUERY = "how do gasless USDC payments actually clear";
const BUDGET_ATOMS = 3000;
const FAILURE_QUERY_ID = "qry_increment4_failure_isolation_v3";

type BalanceMap = Record<string, Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>>;

function sourceWallets() {
  return Object.fromEntries(
    OBOLUS_SOURCE_SEEDS.map((source) => [
      source.source_id,
      getSourceWalletAddress(source.source_id),
    ]),
  ) as Record<string, `0x${string}`>;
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

function diffAtoms(
  before: Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>,
  after: Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>,
  field: "available_atoms" | "credit_total_atoms",
) {
  return (BigInt(after[field]) - BigInt(before[field])).toString();
}

async function waitForBalanceDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  sourceAddresses,
  expectedPayments,
}: {
  buyer: `0x${string}`;
  buyerBefore: Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>;
  sellerBefore: BalanceMap;
  sourceAddresses: Record<string, `0x${string}`>;
  expectedPayments: AcquireSourceResult[];
}) {
  const expectedTotal = expectedPayments.reduce(
    (sum, payment) => sum + BigInt(payment.amount_atoms),
    BigInt(0),
  );

  let buyerAfter = await getGatewayBalanceSnapshot(buyer);
  let sellerAfter = await snapshotBalances(sourceAddresses);

  for (let attempt = 0; attempt < 36; attempt += 1) {
    const buyerDebit = BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms);
    const sellersCredited = expectedPayments.every((payment) => {
      const before = sellerBefore[payment.source_id];
      const after = sellerAfter[payment.source_id];
      if (!before || !after) return false;
      const delta = BigInt(after.credit_total_atoms) - BigInt(before.credit_total_atoms);
      return delta >= BigInt(payment.amount_atoms);
    });

    if (buyerDebit >= expectedTotal && sellersCredited) {
      return { buyerAfter, sellerAfter };
    }

    await new Promise((resolve) => setTimeout(resolve, 5_000));
    buyerAfter = await getGatewayBalanceSnapshot(buyer);
    sellerAfter = await snapshotBalances(sourceAddresses);
  }

  return { buyerAfter, sellerAfter };
}

function paymentSummary(payment: AcquireSourceResult) {
  return {
    source_id: payment.source_id,
    status: payment.status,
    idempotent: payment.idempotent,
    toll_amount_atoms: payment.amount_atoms,
    recipient_wallet: payment.recipient_wallet,
    circle_settlement_id: payment.settlement_id,
    full_content_fetched: Boolean(payment.full_content_snippet),
    full_content_snippet: payment.full_content_snippet,
    error: payment.error,
  };
}

function balanceProof({
  buyerBefore,
  buyerAfter,
  sellerBefore,
  sellerAfter,
  payments,
}: {
  buyerBefore: Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>;
  buyerAfter: Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>;
  sellerBefore: BalanceMap;
  sellerAfter: BalanceMap;
  payments: AcquireSourceResult[];
}) {
  const paid = payments.filter((payment) => payment.status === "paid" && !payment.idempotent);
  const totalPaid = paid.reduce((sum, payment) => sum + BigInt(payment.amount_atoms), BigInt(0));
  return {
    buyer: {
      address: buyerBefore.address,
      before_available_atoms: buyerBefore.available_atoms,
      after_available_atoms: buyerAfter.available_atoms,
      debit_atoms: (BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms)).toString(),
      expected_debit_atoms: totalPaid.toString(),
    },
    sellers: paid.map((payment) => {
      const before = sellerBefore[payment.source_id];
      const after = sellerAfter[payment.source_id];
      return {
        source_id: payment.source_id,
        recipient_wallet: payment.recipient_wallet,
        before_credit_total_atoms: before.credit_total_atoms,
        after_credit_total_atoms: after.credit_total_atoms,
        credited_atoms: diffAtoms(before, after, "credit_total_atoms"),
        expected_credit_atoms: payment.amount_atoms,
      };
    }),
  };
}

const buyerAddress = process.env.BUYER_ADDRESS;
if (!buyerAddress) {
  throw new Error("Missing BUYER_ADDRESS.");
}

const buyer = getAddress(buyerAddress as `0x${string}`);
const sourceAddresses = sourceWallets();
const distinctRecipients = new Set(Object.values(sourceAddresses).map((address) => address.toLowerCase()));
if (distinctRecipients.size !== Object.values(sourceAddresses).length) {
  throw new Error("Source wallets are not distinct.");
}

const queryId = acquireQueryId({ query: QUERY, budget_atoms: BUDGET_ATOMS });

console.log("=== Increment 4 Acquire: real pay-list execution ===");
console.log(JSON.stringify({ query_id: queryId, query: QUERY, budget_atoms: BUDGET_ATOMS }, null, 2));

const buyerBefore = await getGatewayBalanceSnapshot(buyer);
const sellerBefore = await snapshotBalances(sourceAddresses);
const firstRun = await acquireSources({ query: QUERY, budget_atoms: BUDGET_ATOMS });
const firstPaid = firstRun.payments.filter((payment) => payment.status === "paid" && !payment.idempotent);
const firstAfter = await waitForBalanceDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  sourceAddresses,
  expectedPayments: firstPaid,
});

console.log("First run proof:");
console.log(
  JSON.stringify(
    {
      status: firstRun.status,
      pay_list: firstRun.plan.final_pay_list,
      budget_split: firstRun.plan.budget_split,
      planned_access_spend_atoms: firstRun.planned_access_spend_atoms,
      total_new_toll_spend_atoms: firstRun.total_new_toll_spend_atoms,
      payments: firstRun.payments.map(paymentSummary),
      balance_proof: balanceProof({
        buyerBefore,
        buyerAfter: firstAfter.buyerAfter,
        sellerBefore,
        sellerAfter: firstAfter.sellerAfter,
        payments: firstRun.payments,
      }),
    },
    null,
    2,
  ),
);

const rerunBuyerBefore = await getGatewayBalanceSnapshot(buyer);
const rerunSellerBefore = await snapshotBalances(sourceAddresses);
const rerun = await acquireSources({ query: QUERY, budget_atoms: BUDGET_ATOMS });
const rerunBuyerAfter = await getGatewayBalanceSnapshot(buyer);
const rerunSellerAfter = await snapshotBalances(sourceAddresses);

console.log("Idempotent rerun proof:");
console.log(
  JSON.stringify(
    {
      status: rerun.status,
      pay_list: rerun.plan.final_pay_list,
      total_new_toll_spend_atoms: rerun.total_new_toll_spend_atoms,
      payments: rerun.payments.map(paymentSummary),
      balance_proof: balanceProof({
        buyerBefore: rerunBuyerBefore,
        buyerAfter: rerunBuyerAfter,
        sellerBefore: rerunSellerBefore,
        sellerAfter: rerunSellerAfter,
        payments: rerun.payments,
      }),
    },
    null,
    2,
  ),
);

const failureBadSource = firstRun.plan.final_pay_list[0];
const failureBuyerBefore = await getGatewayBalanceSnapshot(buyer);
const failureSellerBefore = await snapshotBalances(sourceAddresses);
const failureRun = await acquireSources({
  query: QUERY,
  budget_atoms: BUDGET_ATOMS,
  query_id: FAILURE_QUERY_ID,
  bad_endpoint_source_id: failureBadSource,
});
const failurePaid = failureRun.payments.filter((payment) => payment.status === "paid" && !payment.idempotent);
const failureAfter = await waitForBalanceDeltas({
  buyer,
  buyerBefore: failureBuyerBefore,
  sellerBefore: failureSellerBefore,
  sourceAddresses,
  expectedPayments: failurePaid,
});

console.log("Failure isolation proof:");
console.log(
  JSON.stringify(
    {
      query_id: FAILURE_QUERY_ID,
      bad_endpoint_source_id: failureBadSource,
      status: failureRun.status,
      pay_list: failureRun.plan.final_pay_list,
      total_new_toll_spend_atoms: failureRun.total_new_toll_spend_atoms,
      payments: failureRun.payments.map(paymentSummary),
      balance_proof: balanceProof({
        buyerBefore: failureBuyerBefore,
        buyerAfter: failureAfter.buyerAfter,
        sellerBefore: failureSellerBefore,
        sellerAfter: failureAfter.sellerAfter,
        payments: failureRun.payments,
      }),
    },
    null,
    2,
  ),
);
