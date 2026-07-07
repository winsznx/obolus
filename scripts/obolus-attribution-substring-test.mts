import {
  loadSourceContentsById,
  type PaidSourceContent,
  verifyClaimAttributions,
} from "../lib/obolus/synthesize.ts";

const [source] = await loadSourceContentsById(["src-001"]);
if (!source) {
  throw new Error("Missing src-001 test source.");
}

const exactQuote =
  "x402 turns the dormant HTTP 402 Payment Required status into a working settlement layer.";
const alteredQuote =
  "x402 turns the dormant HTTP 402 Payment Required status into a working payment layer.";

const [verifiedExact] = verifyClaimAttributions(
  {
    claims: [
      {
        claim: "x402 uses HTTP 402 as a settlement layer.",
        supports: [{ source_id: "src-001", quote: exactQuote }],
      },
    ],
  },
  [source],
);

if (verifiedExact.supports.length !== 1 || verifiedExact.rejected_supports.length !== 0) {
  throw new Error("Exact quote was not accepted by the substring gate.");
}

const [rejectedAltered] = verifyClaimAttributions(
  {
    claims: [
      {
        claim: "x402 uses HTTP 402 as a payment layer.",
        supports: [{ source_id: "src-001", quote: alteredQuote }],
      },
    ],
  },
  [source],
);

if (rejectedAltered.supports.length !== 0 || rejectedAltered.rejected_supports.length !== 1) {
  throw new Error("Altered non-substring quote was not rejected.");
}

const chunkedFullContent =
  "Chunked creator articles store the entire extracted article as source-of-truth. The model receives only retrieved passages, but every royalty quote must still be a literal substring of the full article text.";
const chunkedSource = {
  source_id: "src-chunked-test",
  title: "Chunked source integrity test",
  full_content: chunkedFullContent,
  context_content:
    "The model receives only retrieved passages, but every royalty quote must still be a literal substring of the full article text.",
  retrieved_chunks: [
    {
      source_id: "src-chunked-test",
      chunk_index: 0,
      content:
        "The model receives only retrieved passages, but every royalty quote must still be a literal substring of the full article text.",
      similarity: 1,
      embedding_model: "obolus-hash-embedding-v1",
    },
  ],
  is_chunked: true,
  amount_atoms: "0",
  settlement_id: null,
  recipient_wallet: "0x0000000000000000000000000000000000000000",
} satisfies PaidSourceContent;

const chunkedExactQuote =
  "every royalty quote must still be a literal substring of the full article text.";
const chunkedAlteredQuote =
  "every royalty quote must still be a literal summary of the full article text.";

const [verifiedChunkedExact] = verifyClaimAttributions(
  {
    claims: [
      {
        claim: "Chunked royalty quotes must be substrings of the full article.",
        supports: [{ source_id: "src-chunked-test", quote: chunkedExactQuote }],
      },
    ],
  },
  [chunkedSource],
);

if (
  verifiedChunkedExact.supports.length !== 1 ||
  verifiedChunkedExact.rejected_supports.length !== 0
) {
  throw new Error("Exact chunked quote was not accepted by the substring gate.");
}

const [rejectedChunkedAltered] = verifyClaimAttributions(
  {
    claims: [
      {
        claim: "Chunked royalty quotes may be summaries.",
        supports: [{ source_id: "src-chunked-test", quote: chunkedAlteredQuote }],
      },
    ],
  },
  [chunkedSource],
);

if (
  rejectedChunkedAltered.supports.length !== 0 ||
  rejectedChunkedAltered.rejected_supports.length !== 1
) {
  throw new Error("Altered chunked non-substring quote was not rejected.");
}

console.log(
  JSON.stringify(
    {
      status: "passed",
      exact_quote_accepted: verifiedExact.supports[0].quote,
      altered_quote_rejected: rejectedAltered.rejected_supports[0],
      chunked_exact_quote_accepted: verifiedChunkedExact.supports[0].quote,
      chunked_altered_quote_rejected: rejectedChunkedAltered.rejected_supports[0],
    },
    null,
    2,
  ),
);
