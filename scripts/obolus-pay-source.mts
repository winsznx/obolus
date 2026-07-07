import { GatewayClient } from "@circle-fin/x402-batching/client";
import { atomsToUsdc, usdcToAtoms } from "../lib/obolus/money.ts";
import {
  OBOLUS_MAX_SOURCE_PAYMENT_ATOMS,
  OBOLUS_SOURCE_ID,
} from "../lib/obolus/source-data.ts";

const MAX_DEPOSIT_ATOMS = 2_000_000n;
const DEFAULT_DEPOSIT_ATOMS = 2_000_000n;
const DEFAULT_LIMIT_ATOMS = 100_000n;
const ARC_SCAN_BASE = "https://testnet.arcscan.app";

function argValue(flag: string) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeHeader<T>(header: string): T {
  return JSON.parse(Buffer.from(header, "base64").toString("utf-8")) as T;
}

async function gatewayBalanceApi(address: string) {
  const response = await fetch("https://gateway-api-testnet.circle.com/v1/balances", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: "USDC",
      sources: [{ domain: 26, depositor: address }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Gateway balance API failed: ${response.status}`);
  }

  const data = await response.json();
  return data.balances?.[0] ?? null;
}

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

const buyerPrivateKey = process.env.BUYER_PRIVATE_KEY as `0x${string}` | undefined;
const sellerPrivateKey = process.env.SELLER_PRIVATE_KEY as `0x${string}` | undefined;

if (!buyerPrivateKey || !sellerPrivateKey) {
  throw new Error("Missing buyer/seller private keys. Run npm run generate-wallets first.");
}

const baseUrl = process.env.BASE_URL ?? "http://localhost:3000";
const sourceUrl = `${baseUrl}/api/sources/${OBOLUS_SOURCE_ID}`;
const limitAtoms = argValue("--limit")
  ? usdcToAtoms(argValue("--limit")!)
  : DEFAULT_LIMIT_ATOMS;

const buyer = new GatewayClient({
  chain: "arcTestnet",
  privateKey: buyerPrivateKey,
});
const seller = new GatewayClient({
  chain: "arcTestnet",
  privateKey: sellerPrivateKey,
});

async function ensureDeposit() {
  const depositAtoms = DEFAULT_DEPOSIT_ATOMS;

  if (depositAtoms > MAX_DEPOSIT_ATOMS) {
    throw new Error("Deposit exceeds the 2 USDC cap.");
  }

  const balances = await buyer.getBalances();
  if (balances.gateway.available >= depositAtoms) {
    console.log(`Buyer Gateway already funded: ${balances.gateway.formattedAvailable} USDC`);
    return;
  }

  console.log(`Depositing ${atomsToUsdc(depositAtoms)} USDC into buyer Gateway balance...`);
  const result = await buyer.deposit(atomsToUsdc(depositAtoms));
  console.log(`Buyer Gateway deposit tx: ${result.depositTxHash}`);
}

async function waitForSellerCredit(before: bigint, amount: bigint) {
  const target = before + amount;

  for (let attempt = 0; attempt < 30; attempt++) {
    const balances = await seller.getBalances();

    if (balances.gateway.available >= target) {
      return balances;
    }

    await sleep(10_000);
  }

  return seller.getBalances();
}

await ensureDeposit();

const sellerBefore = await seller.getBalances();
const unpaid = await fetch(sourceUrl, { method: "GET" });
const paymentRequiredHeader = unpaid.headers.get("PAYMENT-REQUIRED");

if (unpaid.status !== 402 || !paymentRequiredHeader) {
  throw new Error(`Expected unpaid 402 with PAYMENT-REQUIRED, got ${unpaid.status}`);
}

const paymentRequired = decodeHeader<PaymentRequired>(paymentRequiredHeader);
const arcRequirement = paymentRequired.accepts.find(
  (requirement) =>
    requirement.network === "eip155:5042002" &&
    requirement.extra?.name === "GatewayWalletBatched",
);

if (!arcRequirement) {
  throw new Error("402 did not include an Arc Gateway batching requirement.");
}

const sourcePriceAtoms = BigInt(arcRequirement.amount);

if (sourcePriceAtoms > OBOLUS_MAX_SOURCE_PAYMENT_ATOMS) {
  throw new Error("Source price exceeds the single-payment cap.");
}

if (sourcePriceAtoms > limitAtoms) {
  throw new Error("Source price exceeds the run limit.");
}

console.log("Unpaid proof:");
console.log(
  JSON.stringify(
    {
      status: unpaid.status,
      network: arcRequirement.network,
      asset: arcRequirement.asset,
      amount: arcRequirement.amount,
      payTo: arcRequirement.payTo,
      abstract: paymentRequired.metadata?.abstract,
    },
    null,
    2,
  ),
);

const paid = await buyer.pay(sourceUrl);

if (paid.status !== 200 || paid.amount !== sourcePriceAtoms) {
  throw new Error(`Unexpected paid result: ${paid.status}, ${paid.amount.toString()}`);
}

const sellerAfter = await waitForSellerCredit(sellerBefore.gateway.available, paid.amount);
const transaction = paid.transaction || null;
const arcscanUrl = transaction?.startsWith("0x")
  ? `${ARC_SCAN_BASE}/tx/${transaction}`
  : null;
const sellerGatewayApiAfter = await gatewayBalanceApi(process.env.SELLER_ADDRESS!);

console.log("Paid proof:");
console.log(
  JSON.stringify(
    {
      status: paid.status,
      amount_usdc_atoms: paid.amount.toString(),
      amount_usdc: paid.formattedAmount,
      gateway_transaction: transaction,
      arcscan_url: arcscanUrl,
      seller_gateway_before_atoms: sellerBefore.gateway.available.toString(),
      seller_gateway_after_atoms: sellerAfter.gateway.available.toString(),
      seller_gateway_pending_batch: sellerGatewayApiAfter?.pendingBatch ?? "0",
      full_content: (paid.data as { full_content?: string }).full_content,
    },
    null,
    2,
  ),
);
