import { atomsToUsdc, usdcToAtoms } from "./money.ts";

const GATEWAY_BALANCES_URL = "https://gateway-api-testnet.circle.com/v1/balances";
const ARC_TESTNET_DOMAIN = 26;

function parseGatewayAtoms(value: unknown) {
  if (typeof value !== "string") return BigInt(0);
  return value.includes(".") ? usdcToAtoms(value) : BigInt(value);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type GatewayBalanceSnapshot = {
  address: `0x${string}`;
  queried_at: string;
  attestation_source: "Circle Gateway balance API";
  available_atoms: string;
  pending_batch_atoms: string;
  withdrawing_atoms: string;
  withdrawable_atoms: string;
  credit_total_atoms: string;
  available_usdc: string;
  pending_batch_usdc: string;
  withdrawing_usdc: string;
  withdrawable_usdc: string;
  credit_total_usdc: string;
};

export async function getGatewayBalanceSnapshot(
  address: `0x${string}`,
): Promise<GatewayBalanceSnapshot> {
  let response: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      response = await fetch(GATEWAY_BALANCES_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          token: "USDC",
          sources: [{ domain: ARC_TESTNET_DOMAIN, depositor: address }],
        }),
      });
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 3) throw error;
      await sleep(1000 * (attempt + 1));
    }
  }

  if (!response) {
    throw lastError instanceof Error ? lastError : new Error("Gateway balance API failed.");
  }

  if (!response.ok) {
    throw new Error(`Gateway balance API failed: ${response.status} ${await response.text()}`);
  }

  const data = await response.json();
  const balance = data.balances?.[0] ?? {};
  const available = parseGatewayAtoms(balance.balance ?? "0");
  const pendingBatch = parseGatewayAtoms(balance.pendingBatch ?? "0");
  const withdrawing = parseGatewayAtoms(balance.withdrawing ?? "0");
  const withdrawable = parseGatewayAtoms(balance.withdrawable ?? "0");
  const creditTotal = available + pendingBatch;

  return {
    address,
    queried_at: new Date().toISOString(),
    attestation_source: "Circle Gateway balance API",
    available_atoms: available.toString(),
    pending_batch_atoms: pendingBatch.toString(),
    withdrawing_atoms: withdrawing.toString(),
    withdrawable_atoms: withdrawable.toString(),
    credit_total_atoms: creditTotal.toString(),
    available_usdc: atomsToUsdc(available),
    pending_batch_usdc: atomsToUsdc(pendingBatch),
    withdrawing_usdc: atomsToUsdc(withdrawing),
    withdrawable_usdc: atomsToUsdc(withdrawable),
    credit_total_usdc: atomsToUsdc(creditTotal),
  };
}
