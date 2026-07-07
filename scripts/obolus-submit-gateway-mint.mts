import { createClient } from "@supabase/supabase-js";
import { CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";

const GATEWAY_MINTER_ABI = [
  {
    name: "gatewayMint",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "attestationPayload", type: "bytes" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

function argValue(name: string) {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const attestation = (argValue("attestation") ?? process.env.OBOLUS_PENDING_ATTESTATION) as
  | `0x${string}`
  | undefined;
const signature = (argValue("signature") ?? process.env.OBOLUS_PENDING_SIGNATURE) as
  | `0x${string}`
  | undefined;
const sourceId = argValue("source-id") ?? "src-002";
const amountAtoms = argValue("amount-atoms") ?? "7000";

if (!attestation || !signature) {
  throw new Error("Pass --attestation=0x... and --signature=0x...");
}

const gasPayerPrivateKey = (process.env.OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY ??
  process.env.BUYER_PRIVATE_KEY) as `0x${string}` | undefined;

if (!gasPayerPrivateKey) {
  throw new Error("Missing OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY or BUYER_PRIVATE_KEY.");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env vars.");

const supabase = createClient(supabaseUrl, serviceRoleKey);
const creatorWallet = getSourceWalletAddress(sourceId);
const before = await getGatewayBalanceSnapshot(creatorWallet);
const chainConfig = CHAIN_CONFIGS.arcTestnet;
const gasPayer = privateKeyToAccount(gasPayerPrivateKey);
const transport = chainConfig.rpcUrl ? http(chainConfig.rpcUrl) : http();
const walletClient = createWalletClient({
  account: gasPayer,
  chain: chainConfig.chain,
  transport,
});
const publicClient = createPublicClient({
  chain: chainConfig.chain,
  transport,
});

function jsonSafe(value: unknown) {
  return JSON.parse(
    JSON.stringify(value, (_, entry) =>
      typeof entry === "bigint" ? entry.toString() : entry,
    ),
  ) as unknown;
}

const txHash = await walletClient.writeContract({
  address: chainConfig.gatewayMinter,
  abi: GATEWAY_MINTER_ABI,
  functionName: "gatewayMint",
  args: [attestation, signature],
});
console.log(`Submitted gatewayMint tx ${txHash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
const after = await getGatewayBalanceSnapshot(creatorWallet);

const { data: row, error: rowError } = await supabase
  .from("creator_withdrawals")
  .select("id,raw")
  .ilike("creator_wallet", creatorWallet)
  .eq("amount_atoms", amountAtoms)
  .eq("status", "failed")
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

if (rowError) {
  throw new Error(`Failed to find failed withdrawal row: ${rowError.message}`);
}

if (row?.id) {
  const { error } = await supabase
    .from("creator_withdrawals")
    .update({
      status: "confirmed",
      tx_hash: txHash,
      raw: {
        ...(row.raw ?? {}),
        relayed_mint: {
          gas_payer: gasPayer.address,
          tx_hash: txHash,
          receipt: jsonSafe(receipt),
          before,
          after,
        },
      },
    })
    .eq("id", row.id);

  if (error) {
    throw new Error(`Failed to update withdrawal row: ${error.message}`);
  }
}

console.log(
  JSON.stringify(
    {
      status: "confirmed",
      source_id: sourceId,
      creator_wallet: creatorWallet,
      gas_payer: gasPayer.address,
      tx_hash: txHash,
      arcscan_url: `https://testnet.arcscan.app/tx/${txHash}`,
      updated_withdrawal_id: row?.id ?? null,
      before,
      after,
    },
    null,
    2,
  ),
);
