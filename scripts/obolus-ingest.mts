import { ingestSource } from "../lib/obolus/ingest.ts";

function readArg(name: string) {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match?.slice(prefix.length);
}

const sourceUrl = readArg("url");
const authorWallet = readArg("wallet");
const priceAtoms = readArg("price-atoms");
const title = readArg("title");
const sourceKind = readArg("kind");

if (!sourceUrl || !authorWallet || !priceAtoms) {
  throw new Error(
    "Usage: npm run obolus:ingest -- --url=https://example.com/article --wallet=0x... --price-atoms=500 [--title='Optional title']",
  );
}

const source = await ingestSource({
    source_url: sourceUrl,
    author_wallet: authorWallet,
    price_atoms: priceAtoms,
    source_kind: sourceKind,
    title,
});

console.log(
  JSON.stringify(
    {
      status: "ingested",
      source,
    },
    null,
    2,
  ),
);
