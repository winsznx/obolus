import { discoverSources } from "../lib/obolus/discovery.ts";

function readArg(name: string) {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match?.slice(prefix.length);
}

const queryArg = readArg("query");

const QUERIES = queryArg ? [queryArg] : [
  "how do gasless USDC payments actually clear",
  "why should AI agents pay the publishers they cite",
  "how do agents build trust with each other",
];

for (const query of QUERIES) {
  const candidates = await discoverSources(query, 5);
  const leakedFullContent = candidates.some((candidate) =>
    Object.prototype.hasOwnProperty.call(candidate, "full_content"),
  );

  if (leakedFullContent) {
    throw new Error("Discovery leaked full_content.");
  }

  console.log(JSON.stringify({ query, candidates }, null, 2));
}
