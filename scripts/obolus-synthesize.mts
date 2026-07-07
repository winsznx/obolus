import {
  allQuotesVerified,
  attributeAnswer,
  computeContributionWeights,
  getQueryRunBudget,
  loadPaidSourceContents,
  loadSourceContentsById,
  persistSynthesisResult,
  synthesizeAnswer,
} from "../lib/obolus/synthesize.ts";

const MAIN_QUERY_ID = "qry_5c178f87ef70c9e8f96057b9";
const QUERY = "how do gasless USDC payments actually clear";

function claimView(claim: Awaited<ReturnType<typeof attributeAnswer>>[number]) {
  return {
    claim: claim.claim,
    supports: claim.supports.map((support) => ({
      source_id: support.source_id,
      verbatim_quote: support.quote,
    })),
    rejected_supports: claim.rejected_supports,
  };
}

const run = await getQueryRunBudget(MAIN_QUERY_ID);
const paidSources = await loadPaidSourceContents(MAIN_QUERY_ID, {
  retrievalText: QUERY,
});

if (paidSources.length === 0) {
  throw new Error(`No paid sources found for ${MAIN_QUERY_ID}.`);
}

const answer = await synthesizeAnswer({
  query: QUERY,
  paidSources,
});

const attributionSources = await loadPaidSourceContents(MAIN_QUERY_ID, {
  retrievalText: `${QUERY}\n\n${answer}`,
});
const verifiedClaims = await attributeAnswer({
  query: QUERY,
  answer,
  paidSources: attributionSources,
});

const allVerified = allQuotesVerified(verifiedClaims);
if (!allVerified) {
  console.log(
    JSON.stringify(
      {
        error: "At least one claim lacked a verified quote or had a rejected quote.",
        claims: verifiedClaims.map(claimView),
      },
      null,
      2,
    ),
  );
  throw new Error("Main attribution failed the substring integrity gate.");
}

const weights = computeContributionWeights({
  paidSources: attributionSources,
  verifiedClaims,
  royaltyPoolAtoms: BigInt(run.royalty_pool_atoms),
});

await persistSynthesisResult({
  queryId: MAIN_QUERY_ID,
  answer,
  verifiedClaims,
  weights,
});

const extraZeroSource = (await loadSourceContentsById(["src-003"]))[0];
if (!extraZeroSource) {
  throw new Error("Unable to load src-003 for zero-grounding case.");
}

const forcedPaidSources = [...paidSources, extraZeroSource].sort((a, b) =>
  a.source_id.localeCompare(b.source_id),
);
const zeroGroundingWeights = computeContributionWeights({
  paidSources: forcedPaidSources,
  verifiedClaims,
  royaltyPoolAtoms: BigInt(run.royalty_pool_atoms),
});

const zeroRow = zeroGroundingWeights.find((row) => row.source_id === "src-003");
if (!zeroRow || zeroRow.weight !== "0.000000" || zeroRow.royalty_atoms !== "0") {
  throw new Error("Zero-grounding source did not resolve to zero weight and zero royalty.");
}

console.log(
  JSON.stringify(
    {
      query_id: MAIN_QUERY_ID,
      query: QUERY,
      budget_split: {
        budget_atoms: run.budget_atoms,
        access_cap_atoms: run.access_cap_atoms,
        royalty_pool_atoms: run.royalty_pool_atoms,
        reserve_atoms: run.reserve_atoms,
      },
      paid_source_ids: paidSources.map((source) => source.source_id),
      answer,
      attribution: {
        all_quotes_verified: allVerified,
        claims: verifiedClaims.map(claimView),
      },
      contribution_weights: weights,
      computed_not_paid_royalty_pool_atoms: run.royalty_pool_atoms,
      zero_grounding_case: {
        forced_paid_source_ids: forcedPaidSources.map((source) => source.source_id),
        note:
          "Forced weighting input includes src-003 as a paid-set source, but no verified claim cites it.",
        contribution_weights: zeroGroundingWeights,
      },
    },
    null,
    2,
  ),
);
