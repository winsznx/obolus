import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { getGatewayBalanceSnapshot } from "@/lib/obolus/gateway-balances";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address")?.trim();
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return NextResponse.json({ error: "Pass a valid address query param." }, { status: 400 });
  }

  try {
    const balance = await getGatewayBalanceSnapshot(getAddress(address as `0x${string}`));
    return NextResponse.json({ balance });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to read Gateway balance.", message }, { status: 502 });
  }
}
