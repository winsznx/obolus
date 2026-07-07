import { getAddress } from "viem";
import { getGatewayBalanceSnapshot } from "../lib/obolus/gateway-balances.ts";
import { sourceWalletEnvKey } from "../lib/obolus/source-wallets.ts";

const sourceId = process.argv.find((arg) => arg.startsWith("--source-id="))?.split("=")[1];
const addressArg = process.argv.find((arg) => arg.startsWith("--address="))?.split("=")[1];
const address = addressArg
  ? getAddress(addressArg as `0x${string}`)
  : sourceId
    ? getAddress(process.env[sourceWalletEnvKey(sourceId, "address")] as `0x${string}`)
    : undefined;

if (!address) {
  throw new Error("Pass --source-id=<id> or --address=<0x...>.");
}

console.log(JSON.stringify(await getGatewayBalanceSnapshot(address), null, 2));
