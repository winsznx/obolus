import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import {
  createPublicClient,
  createWalletClient,
  http,
  maxUint256,
  pad,
  parseUnits,
  zeroAddress,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getAddress } from "viem";
import { atomsToUsdc } from "../lib/obolus/money.ts";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import { sourceWalletEnvKey } from "../lib/obolus/source-wallets.ts";

const DEFAULT_SOURCE_ID = "src-002";
const DEFAULT_WITHDRAWAL_ATOMS = BigInt(10_000);
const DEFAULT_MAX_FEE_USDC = "0.005";
const PAYOUT_ADDRESS_KEY = "OBOLUS_CREATOR_WITHDRAWAL_PAYOUT_ADDRESS";
const PAYOUT_PRIVATE_KEY_KEY = "OBOLUS_CREATOR_WITHDRAWAL_PAYOUT_PRIVATE_KEY";
const GATEWAY_API_TESTNET = "https://gateway-api-testnet.circle.com/v1";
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

function replaceOrAppend(content: string, key: string, line: string) {
  const regex = new RegExp(`^${key}=.*$`, "m");
  return regex.test(content)
    ? content.replace(regex, line)
    : `${content.trimEnd()}\n${line}`;
}

function ensurePayoutWallet() {
  const envPath = path.resolve(".env.local");
  let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";
  const existingAddress = process.env[PAYOUT_ADDRESS_KEY];
  const existingPrivateKey = process.env[PAYOUT_PRIVATE_KEY_KEY];

  if (existingAddress && existingPrivateKey) {
    return getAddress(existingAddress as `0x${string}`);
  }

  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  content = replaceOrAppend(content, PAYOUT_ADDRESS_KEY, `${PAYOUT_ADDRESS_KEY}=${account.address}`);
  content = replaceOrAppend(
    content,
    PAYOUT_PRIVATE_KEY_KEY,
    `${PAYOUT_PRIVATE_KEY_KEY}=${privateKey}`,
  );
  fs.writeFileSync(envPath, `${content.trimEnd()}\n`);
  process.env[PAYOUT_ADDRESS_KEY] = account.address;
  process.env[PAYOUT_PRIVATE_KEY_KEY] = privateKey;
  console.log(`Generated payout wallet ${account.address}`);
  return account.address;
}

const sourceId = argValue("source-id") ?? DEFAULT_SOURCE_ID;
const amountAtoms = BigInt(argValue("amount-atoms") ?? DEFAULT_WITHDRAWAL_ATOMS.toString());
const maxFee = argValue("max-fee") ?? DEFAULT_MAX_FEE_USDC;
const amountUsdc = atomsToUsdc(amountAtoms);
const force = process.argv.includes("--force");
const sourcePrivateKey = process.env[sourceWalletEnvKey(sourceId, "private_key")] as
  | `0x${string}`
  | undefined;
const sourceAddressValue = process.env[sourceWalletEnvKey(sourceId, "address")] as
  | `0x${string}`
  | undefined;

if (!sourcePrivateKey || !sourceAddressValue) {
  throw new Error(`Missing source wallet env vars for ${sourceId}.`);
}
if (amountAtoms <= BigInt(0)) {
  throw new Error("Withdrawal amount must be positive.");
}

const sourceAddress = getAddress(sourceAddressValue);
const payoutAddress = ensurePayoutWallet();
const sourceAccount = privateKeyToAccount(sourcePrivateKey);
const gasPayerPrivateKey = (process.env.OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY ??
  process.env.BUYER_PRIVATE_KEY) as `0x${string}` | undefined;

if (!gasPayerPrivateKey) {
  throw new Error("Missing OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY or BUYER_PRIVATE_KEY.");
}

const gasPayer = privateKeyToAccount(gasPayerPrivateKey);
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Missing Supabase env vars.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

if (!force) {
  const { data, error } = await supabase
    .from("creator_withdrawals")
    .select("id,created_at,creator_wallet,payout_wallet,amount_atoms,amount_usdc,tx_hash,status")
    .ilike("creator_wallet", sourceAddress)
    .eq("status", "confirmed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to check existing creator withdrawal: ${error.message}`);
  }

  if (data?.tx_hash) {
    console.log("Existing confirmed creator withdrawal found; not withdrawing again.");
    console.log(JSON.stringify(data, null, 2));
    process.exit(0);
  }
}

const before = await getGatewayBalanceSnapshot(sourceAddress);
if (BigInt(before.available_atoms) < amountAtoms) {
  throw new Error(
    `Insufficient src-002 Gateway balance: available ${before.available_atoms} atoms, tried to withdraw ${amountAtoms.toString()} atoms.`,
  );
}

const { data: inserted, error: insertError } = await supabase
  .from("creator_withdrawals")
  .insert({
    creator_wallet: sourceAddress,
    payout_wallet: payoutAddress,
    amount_atoms: amountAtoms.toString(),
    amount_usdc: amountUsdc,
    source_chain: "arcTestnet",
    destination_chain: "arcTestnet",
    status: "submitted",
    raw: { before, gas_payer: gasPayer.address },
  })
  .select("id")
  .single();

if (insertError) {
  throw new Error(`Failed to record submitted withdrawal: ${insertError.message}`);
}

try {
  if (sourceAccount.address.toLowerCase() !== sourceAddress.toLowerCase()) {
    throw new Error(
      `Source private key address ${sourceAccount.address} does not match configured ${sourceAddress}.`,
    );
  }

  const chainConfig = CHAIN_CONFIGS.arcTestnet;
  const withdrawAmount = parseUnits(amountUsdc, 6);
  const maxFeeAtoms = parseUnits(maxFee, 6);
  const addressToBytes32 = (address: `0x${string}`) => pad(address.toLowerCase() as `0x${string}`, {
    size: 32,
  });
  const burnIntent = {
    maxBlockHeight: maxUint256,
    maxFee: maxFeeAtoms,
    spec: {
      version: 1,
      sourceDomain: chainConfig.domain,
      destinationDomain: chainConfig.domain,
      sourceContract: addressToBytes32(chainConfig.gatewayWallet),
      destinationContract: addressToBytes32(chainConfig.gatewayMinter),
      sourceToken: addressToBytes32(chainConfig.usdc),
      destinationToken: addressToBytes32(chainConfig.usdc),
      sourceDepositor: addressToBytes32(sourceAccount.address),
      destinationRecipient: addressToBytes32(payoutAddress),
      sourceSigner: addressToBytes32(sourceAccount.address),
      destinationCaller: addressToBytes32(zeroAddress),
      value: withdrawAmount,
      salt: generatePrivateKey(),
      hookData: "0x",
    },
  };
  const signature = await sourceAccount.signTypedData({
    domain: { name: "GatewayWallet", version: "1" },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
      ],
      TransferSpec: [
        { name: "version", type: "uint32" },
        { name: "sourceDomain", type: "uint32" },
        { name: "destinationDomain", type: "uint32" },
        { name: "sourceContract", type: "bytes32" },
        { name: "destinationContract", type: "bytes32" },
        { name: "sourceToken", type: "bytes32" },
        { name: "destinationToken", type: "bytes32" },
        { name: "sourceDepositor", type: "bytes32" },
        { name: "destinationRecipient", type: "bytes32" },
        { name: "sourceSigner", type: "bytes32" },
        { name: "destinationCaller", type: "bytes32" },
        { name: "value", type: "uint256" },
        { name: "salt", type: "bytes32" },
        { name: "hookData", type: "bytes" },
      ],
      BurnIntent: [
        { name: "maxBlockHeight", type: "uint256" },
        { name: "maxFee", type: "uint256" },
        { name: "spec", type: "TransferSpec" },
      ],
    },
    primaryType: "BurnIntent",
    message: burnIntent,
  });
  const gatewayResponse = await fetch(`${GATEWAY_API_TESTNET}/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify([{ burnIntent, signature }], (_, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  });
  const gatewayResult = await gatewayResponse.json();

  if (
    gatewayResult.success === false ||
    gatewayResult.error ||
    !gatewayResult.attestation ||
    !gatewayResult.signature
  ) {
    throw new Error(
      `Gateway API error: ${
        gatewayResult.message ?? gatewayResult.error ?? JSON.stringify(gatewayResult)
      }`,
    );
  }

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
  const mintTxHash = await walletClient.writeContract({
    address: chainConfig.gatewayMinter,
    abi: GATEWAY_MINTER_ABI,
    functionName: "gatewayMint",
    args: [gatewayResult.attestation, gatewayResult.signature],
  });
  await publicClient.waitForTransactionReceipt({ hash: mintTxHash });
  const after = await getGatewayBalanceSnapshot(sourceAddress);

  await supabase
    .from("creator_withdrawals")
    .update({
      status: "confirmed",
      tx_hash: mintTxHash,
      raw: {
        before,
        gateway_result: gatewayResult,
        gas_payer: gasPayer.address,
        mint_tx_hash: mintTxHash,
        after,
      },
    })
    .eq("id", inserted.id);

  console.log(
    JSON.stringify(
      {
        status: "confirmed",
        source_id: sourceId,
        creator_wallet: sourceAddress,
        payout_wallet: payoutAddress,
        gas_payer: gasPayer.address,
        amount_atoms: amountAtoms.toString(),
        amount_usdc: amountUsdc,
        max_fee_usdc: maxFee,
        tx_hash: mintTxHash,
        arcscan_url: `https://testnet.arcscan.app/tx/${mintTxHash}`,
        before,
        after,
      },
      null,
      2,
    ),
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  await supabase
    .from("creator_withdrawals")
    .update({
      status: "failed",
      raw: { before, gas_payer: gasPayer.address, error: message },
    })
    .eq("id", inserted.id);
  throw error;
}
