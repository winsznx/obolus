import { createClient } from "@supabase/supabase-js";
import { getSourceWalletAddress } from "../lib/obolus/source-wallets.ts";

function argValue(name: string) {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const sourceId = argValue("source-id") ?? "src-002";
const amountAtoms = argValue("amount-atoms") ?? "7000";
const txHash = argValue("tx-hash");

if (!txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
  throw new Error("Pass --tx-hash=<0x transaction hash>.");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env vars.");

const creatorWallet = getSourceWalletAddress(sourceId);
const supabase = createClient(supabaseUrl, serviceRoleKey);
const arcscanUrl = `https://testnet.arcscan.app/tx/${txHash}`;

const { data: row, error: findError } = await supabase
  .from("creator_withdrawals")
  .select("id,raw")
  .ilike("creator_wallet", creatorWallet)
  .eq("amount_atoms", amountAtoms)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

if (findError) {
  throw new Error(`Failed to find withdrawal row: ${findError.message}`);
}

if (!row) {
  throw new Error(`No ${amountAtoms}-atom withdrawal row found for ${creatorWallet}.`);
}

const { error } = await supabase
  .from("creator_withdrawals")
  .update({
    status: "confirmed",
    tx_hash: txHash,
    raw: {
      ...(row.raw ?? {}),
      recovered_relay_tx_hash: txHash,
      arcscan_url: arcscanUrl,
    },
  })
  .eq("id", row.id);

if (error) {
  throw new Error(`Failed to persist withdrawal tx: ${error.message}`);
}

console.log(
  JSON.stringify(
    {
      updated_withdrawal_id: row.id,
      creator_wallet: creatorWallet,
      tx_hash: txHash,
      arcscan_url: arcscanUrl,
    },
    null,
    2,
  ),
);
