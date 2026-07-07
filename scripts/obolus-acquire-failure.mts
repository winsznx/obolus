import { getAddress } from "viem";
import { acquireSources, type AcquireSourceResult } from "../lib/obolus/acquire.ts";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import { OBOLUS_SOURCE_SEEDS } from "../lib/obolus/source-data.ts";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";

const QUERY = "how do gasless USDC payments actually clear";
const BUDGET_ATOMS = 3000;
const FAILURE_QUERY_ID = "qry_increment4_failure_isolation_v3";
const BAD_SOURCE_ID = "src-001";

type BalanceSnapshot = Awaited<ReturnType<typeof getGatewayBalanceSnapshot>>;
type BalanceMap = Record<string, BalanceSnapshot>;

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

async function waitForPaidDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  sourceAddresses,
  expectedPayments,
}: {
  buyer: `0x${string}`;
  buyerBefore: BalanceSnapshot;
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

const buyerAddress = process.env.BUYER_ADDRESS;
if (!buyerAddress) {
  throw new Error("Missing BUYER_ADDRESS.");
}

const buyer = getAddress(buyerAddress as `0x${string}`);
const sourceAddresses = sourceWallets();
const buyerBefore = await getGatewayBalanceSnapshot(buyer);
const sellerBefore = await snapshotBalances(sourceAddresses);

const result = await acquireSources({
  query: QUERY,
  budget_atoms: BUDGET_ATOMS,
  query_id: FAILURE_QUERY_ID,
  bad_endpoint_source_id: BAD_SOURCE_ID,
});

if (!result.plan.final_pay_list.includes(BAD_SOURCE_ID)) {
  throw new Error(`${BAD_SOURCE_ID} was not selected, so failure isolation was not exercised.`);
}

const paid = result.payments.filter((payment) => payment.status === "paid" && !payment.idempotent);
const { buyerAfter, sellerAfter } = await waitForPaidDeltas({
  buyer,
  buyerBefore,
  sellerBefore,
  sourceAddresses,
  expectedPayments: paid,
});

console.log(
  JSON.stringify(
    {
      query_id: FAILURE_QUERY_ID,
      bad_endpoint_source_id: BAD_SOURCE_ID,
      status: result.status,
      pay_list: result.plan.final_pay_list,
      access_cap_atoms: result.access_cap_atoms,
      total_new_toll_spend_atoms: result.total_new_toll_spend_atoms,
      payments: result.payments.map(paymentSummary),
      balance_proof: {
        buyer: {
          address: buyer,
          before_available_atoms: buyerBefore.available_atoms,
          after_available_atoms: buyerAfter.available_atoms,
          debit_atoms: (
            BigInt(buyerBefore.available_atoms) - BigInt(buyerAfter.available_atoms)
          ).toString(),
          expected_debit_atoms: paid
            .reduce((sum, payment) => sum + BigInt(payment.amount_atoms), BigInt(0))
            .toString(),
        },
        sellers: paid.map((payment) => {
          const before = sellerBefore[payment.source_id];
          const after = sellerAfter[payment.source_id];
          return {
            source_id: payment.source_id,
            recipient_wallet: payment.recipient_wallet,
            before_credit_total_atoms: before.credit_total_atoms,
            after_credit_total_atoms: after.credit_total_atoms,
            credited_atoms: (
              BigInt(after.credit_total_atoms) - BigInt(before.credit_total_atoms)
            ).toString(),
            expected_credit_atoms: payment.amount_atoms,
          };
        }),
      },
    },
    null,
    2,
  ),
);
