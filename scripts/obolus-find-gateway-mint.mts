import { CHAIN_CONFIGS } from "@circle-fin/x402-batching/client";
import { createPublicClient, getAddress, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const gasPayerPrivateKey = (process.env.OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY ??
  process.env.BUYER_PRIVATE_KEY) as `0x${string}` | undefined;

if (!gasPayerPrivateKey) {
  throw new Error("Missing OBOLUS_WITHDRAWAL_GAS_PAYER_PRIVATE_KEY or BUYER_PRIVATE_KEY.");
}

const gasPayer = privateKeyToAccount(gasPayerPrivateKey);
const chainConfig = CHAIN_CONFIGS.arcTestnet;
const publicClient = createPublicClient({
  chain: chainConfig.chain,
  transport: chainConfig.rpcUrl ? http(chainConfig.rpcUrl) : http(),
});
const latest = await publicClient.getBlockNumber();
const depth = BigInt(process.env.OBOLUS_SCAN_BLOCKS ?? "300");
const fromBlock = latest > depth ? latest - depth : BigInt(0);
const matches: Array<{
  hash: string;
  blockNumber: string;
  from: string;
  to: string | null;
}> = [];

for (let blockNumber = fromBlock; blockNumber <= latest; blockNumber += BigInt(1)) {
  const block = await publicClient.getBlock({
    blockNumber,
    includeTransactions: true,
  });

  for (const tx of block.transactions) {
    if (
      tx.from.toLowerCase() === gasPayer.address.toLowerCase() &&
      tx.to &&
      getAddress(tx.to) === getAddress(chainConfig.gatewayMinter)
    ) {
      matches.push({
        hash: tx.hash,
        blockNumber: blockNumber.toString(),
        from: tx.from,
        to: tx.to,
      });
    }
  }
}

console.log(
  JSON.stringify(
    {
      gas_payer: gasPayer.address,
      gateway_minter: chainConfig.gatewayMinter,
      scanned_from: fromBlock.toString(),
      scanned_to: latest.toString(),
      matches,
    },
    null,
    2,
  ),
);
