import { GatewayClient } from "@circle-fin/x402-batching/client";
import { NextRequest, NextResponse } from "next/server";
import { privateKeyToAccount } from "viem/accounts";
import { atomsToUsdc } from "@/lib/obolus/money";
import { getGatewayBalanceSnapshot } from "@/lib/obolus/gateway-balances";

const MAX_TESTNET_DEPOSIT_ATOMS = BigInt(100_000);

export async function POST(request: NextRequest) {
  let body: { private_key?: unknown; amount_atoms?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const privateKey = typeof body.private_key === "string" ? body.private_key.trim() : "";
  const amountText = String(body.amount_atoms ?? "10000").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    return NextResponse.json(
      {
        error:
          "Pass a valid disposable Arc testnet wallet private key. Never send a real-money wallet key.",
      },
      { status: 400 },
    );
  }
  if (!/^\d+$/.test(amountText)) {
    return NextResponse.json({ error: "amount_atoms must be an integer." }, { status: 400 });
  }

  const amountAtoms = BigInt(amountText);
  if (amountAtoms <= BigInt(0) || amountAtoms > MAX_TESTNET_DEPOSIT_ATOMS) {
    return NextResponse.json(
      {
        error: `Deposit must be between 1 and ${MAX_TESTNET_DEPOSIT_ATOMS.toString()} atoms.`,
      },
      { status: 400 },
    );
  }

  try {
    const client = new GatewayClient({
      chain: "arcTestnet",
      privateKey: privateKey as `0x${string}`,
    });
    const account = privateKeyToAccount(privateKey as `0x${string}`);
    const result = await client.deposit(atomsToUsdc(amountAtoms));
    const balance = await getGatewayBalanceSnapshot(account.address);

    return NextResponse.json({
      address: account.address,
      deposit: {
        approval_tx_hash: result.approvalTxHash ?? null,
        deposit_tx_hash: result.depositTxHash,
        amount_atoms: result.amount.toString(),
        amount_usdc: result.formattedAmount,
      },
      balance,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Gateway deposit failed.", message }, { status: 502 });
  }
}
