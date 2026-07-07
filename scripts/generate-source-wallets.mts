import fs from "fs";
import path from "path";
import { getAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { OBOLUS_SOURCE_SEEDS } from "../lib/obolus/source-data.ts";
import { sourceWalletEnvKey } from "../lib/obolus/source-wallets.ts";

const envPath = path.resolve(".env.local");
const force = process.argv.includes("--force");

function replaceOrAppend(content: string, key: string, line: string) {
  const regex = new RegExp(`^${key}=.*$`, "m");
  return regex.test(content)
    ? content.replace(regex, line)
    : `${content.trimEnd()}\n${line}`;
}

function readEnvValue(content: string, key: string) {
  const match = new RegExp(`^${key}=(.*)$`, "m").exec(content);
  return match?.[1];
}

let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";
const sourceWallets: Array<{ source_id: string; address: `0x${string}` }> = [];

for (const source of OBOLUS_SOURCE_SEEDS) {
  const addressKey = sourceWalletEnvKey(source.source_id, "address");
  const privateKeyKey = sourceWalletEnvKey(source.source_id, "private_key");
  const existingAddress = readEnvValue(content, addressKey);
  const existingPrivateKey = readEnvValue(content, privateKeyKey);

  if (!force && existingAddress && existingPrivateKey) {
    const address = getAddress(existingAddress as `0x${string}`);
    sourceWallets.push({ source_id: source.source_id, address });
    console.log(`${source.source_id}: preserving ${address}`);
    continue;
  }

  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  content = replaceOrAppend(content, addressKey, `${addressKey}=${account.address}`);
  content = replaceOrAppend(content, privateKeyKey, `${privateKeyKey}=${privateKey}`);
  sourceWallets.push({ source_id: source.source_id, address: account.address });
  console.log(`${source.source_id}: generated ${account.address}`);
}

const unique = new Set(sourceWallets.map((wallet) => wallet.address.toLowerCase()));
if (unique.size !== sourceWallets.length) {
  throw new Error("Generated source wallets were not distinct.");
}

fs.writeFileSync(envPath, `${content.trimEnd()}\n`);
console.log(`Wrote ${sourceWallets.length} distinct source wallets to ${envPath}`);
