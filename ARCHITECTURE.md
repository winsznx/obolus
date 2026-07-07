# Architecture

Obolus is a registry, payment, attribution, and receipt system for creator-owned context assets.

The core invariant is simple: the agent can only pay from a fixed budget, can only synthesize from paid content, and can only pay royalties to assets that ground verified claims.

Related docs: [README](./README.md), [Adversarial Testing](./ADVERSARIAL_TESTING.md), [Security](./SECURITY.md), [Notice](./NOTICE.md), [License](./LICENSE).

## Runtime Surfaces

| Surface | Route | Purpose |
| --- | --- | --- |
| Research | `/` and `/research` | Run the full pipeline and stream decisions. |
| Docs | `/docs` | Explain the product and operating model. |
| Creator Studio | `/studio` | Register testnet creator profile and owned context assets. |
| Receipt | `/receipt/[queryId]` | Public proof for one completed run. |
| Creator Page | `/creator/[wallet]` | Public earnings page for a creator wallet. |
| Source API | `/api/sources/[sourceId]` | x402 toll-gated context asset access. |
| Citation License API | `/api/sources/[sourceId]/citation-license` | x402 royalty-gated citation license purchase. |

Public project links:

- Repository: <https://github.com/winsznx/obolus>
- X: <https://x.com/obolusxyz>

## Pipeline

1. Intake validates the question, budget, funding mode, rate limit, and spend caps.
2. Discovery returns free metadata only: title, abstract, tags, price, and relevance.
3. Pay/skip asks the model for a structured decision over all candidates. The model sees metadata, not full content.
4. Acquire pays selected asset tolls through x402 and fetches full content or relevant chunks.
5. Synthesize writes an answer from paid material.
6. Attribute decomposes the answer into atomic claims and maps each claim to source quotes.
7. Verify rejects any quote that is not an exact substring of stored paid source text.
8. Weight computes contribution weights in code from verified claims.
9. Settle pays royalties by buying a citation-license resource from each grounding source.
10. Receipt renders the persisted run, ledger, attribution, balances, and verification data.

## Payment Model

Obolus uses two x402 purchases per contributing source class:

- Toll: paid before reading an asset.
- Royalty: paid after attribution by purchasing a citation-license resource.

Both use the same Circle Gateway pull path:

1. Server returns `402 Payment Required`.
2. Buyer signs an EIP-3009 authorization.
3. Buyer retries with `X-PAYMENT`.
4. Facilitator verifies the payment.
5. Gateway credits the creator's Gateway balance.
6. Periodic Gateway batching produces on-chain settlement activity.

Individual nanopayments do not each create a transaction hash. Creator dashboards show live Gateway balances and withdrawal transactions for on-chain proof.

## Data Model

Important tables:

- `sources`: context asset metadata, asset kind, abstract, price, author wallet, and stored source-of-truth text.
- `source_chunks`: chunked text and stored embeddings for long real assets.
- `query_runs`: query, budget, budget split, status, and run metadata.
- `query_plan_decisions`: per-source pay/skip decision, reason, value estimate, and price.
- `access_payments`: toll and royalty attempts keyed by `(query_id, source_id, kind)`.
- `query_syntheses`: answer text, verified claims, and attribution payload.
- `source_contribution_weights`: code-computed source weights and displayed royalty split.
- `creator_profiles`: creator wallet label and onboarding metadata.
- `creator_withdrawals`: on-chain withdrawal transaction records.

## Budget Split

For a query budget `B`, the default split is:

- 30 percent access cap;
- 60 percent royalty pool;
- 10 percent reserve.

The access cap bounds toll spending. The royalty pool is split only across verified grounding sources. The reserve remains unspent in the current prototype.

All amounts are integer USDC atoms.

## Idempotency

The payment table key is `(query_id, source_id, kind)`, where `kind` is `toll` or `royalty`.

Before signing a payment, the pipeline checks for an existing successful record. Re-running a pipeline step for the same query can fetch persisted data, but it must not double-pay.

## Chunked Real Sources

Short dev sources can fit in full context. Real creator assets cannot be treated that way at scale.

The ingestion path fetches creator-owned URLs, extracts main text, stores the full text as the source of truth, chunks the content, embeds chunks, and retrieves relevant chunks for synthesis and attribution. The asset kind can be article, brief, benchmark, dataset, transcript, API result, security note, or checklist.

The substring gate still checks quotes against the stored source text, not against a model summary.

## Context Asset Model

Obolus does not require the paid unit to be a traditional article. The registry is designed for any creator-owned context that an agent can inspect, cite, and pay for:

- protocol notes and implementation guides;
- benchmark tables and comparison datasets;
- security checklists and audit memos;
- API snapshots and integration results;
- market or research briefs for niche domains;
- community transcripts and expert Q&A summaries.

This matters because many valuable agent decisions are made from small, specific pieces of context rather than long-form publishing. The pay/skip step works from free metadata, while attribution and royalties only use paid content that passes the substring gate.

## Funding Modes

Sponsored mode uses the central server-side buyer wallet. This is the default hackathon demand path because askers can run a query without wallet setup.

Test wallet mode creates a disposable Arc Testnet wallet for a tester, helps them fund/deposit it, and uses that wallet for research payments. This is useful when reviewers want to see their own wallet pay.

Neither mode is production custody. Creator withdrawals are also server-signed: the withdrawal endpoint signs with the server-side seller wallet key rather than each creator signing self-custodially. Production would move withdrawal signing to the creator's own browser wallet.

## Verification Story

For each payment row, the app shows:

- the Circle/Gateway settlement id;
- the recipient creator wallet;
- amount in atoms and USDC;
- state as settled/batched or pending;
- live Gateway balance for relevant creators;
- withdrawal transactions when Gateway earnings are withdrawn on-chain.

The app does not fabricate per-nanopayment transaction hashes.

## Scale Limits

The current build is enough for a curated hackathon cohort. The next production hardening steps are:

- stronger creator ownership proof;
- background job queue instead of in-process run execution;
- persistent per-IP and per-wallet rate limiting;
- reconciliation for expired or delayed Gateway authorizations;
- reputation and abuse controls for open registration;
- semantic entailment verification in addition to literal substring checks.
