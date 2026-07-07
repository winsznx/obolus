import { getAddress, verifyMessage } from "viem";

export type CreatorSubmissionMessage = {
  wallet: `0x${string}`;
  display_name: string;
  source_url: string;
  price_atoms: string;
  nonce: string;
};

export function creatorSubmissionMessage(input: CreatorSubmissionMessage) {
  return [
    "Obolus creator source submission",
    `Wallet: ${getAddress(input.wallet)}`,
    `Display name: ${input.display_name.trim()}`,
    `Source URL: ${input.source_url.trim()}`,
    `Price atoms: ${input.price_atoms}`,
    `Nonce: ${input.nonce}`,
    "I confirm I own or am authorized to monetize this source on Obolus testnet.",
  ].join("\n");
}

export async function verifyCreatorSignature({
  wallet,
  message,
  signature,
}: {
  wallet: `0x${string}`;
  message: string;
  signature: `0x${string}`;
}) {
  const ok = await verifyMessage({
    address: getAddress(wallet),
    message,
    signature,
  });

  if (!ok) {
    throw new Error("Creator signature did not verify for the submitted wallet.");
  }
}
