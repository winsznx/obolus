import { getAddress } from "viem";

export function sourceWalletEnvKey(sourceId: string, field: "address" | "private_key") {
  const normalized = sourceId.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  return `OBOLUS_SOURCE_${normalized}_${field.toUpperCase()}`;
}

export function getSourceWalletAddress(sourceId: string) {
  const key = sourceWalletEnvKey(sourceId, "address");
  const value = process.env[key];

  if (!value) {
    throw new Error(`Missing ${key}. Run npm run generate-source-wallets first.`);
  }

  return getAddress(value as `0x${string}`);
}

export function assertDistinctSourceWallets(sourceIds: readonly string[]) {
  const addresses = sourceIds.map((sourceId) => getSourceWalletAddress(sourceId));
  const unique = new Set(addresses.map((address) => address.toLowerCase()));

  if (unique.size !== addresses.length) {
    throw new Error("Each Obolus source must have a distinct author wallet.");
  }

  return addresses;
}
