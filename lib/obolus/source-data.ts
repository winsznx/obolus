export const OBOLUS_SOURCE_ID = "src-001";
export const OBOLUS_MAX_SOURCE_PAYMENT_ATOMS = BigInt(10_000);

export const OBOLUS_SOURCE_SEEDS = [
{
  source_id: OBOLUS_SOURCE_ID,
  title: "How x402 and Circle Gateway settle sub-cent USDC payments",
  tags: ["x402", "circle-gateway", "nanopayments", "arc", "usdc", "batching"],
  abstract:
    "A plain-English walkthrough of how an x402 payment actually clears: the 402 handshake, the offchain EIP-3009 authorization, and how Circle Gateway batches many sub-cent authorizations into one onchain settlement on Arc. Covers why the buyer makes a single onchain deposit and everything after is gasless.",
  full_content:
    "x402 turns the dormant HTTP 402 Payment Required status into a working settlement layer. A client requests a resource; the server returns 402 with a PAYMENT-REQUIRED header describing the price, asset, network, and recipient. The client signs an EIP-3009 TransferWithAuthorization over those exact terms — entirely offchain, no gas — and retries with the signed payload in an X-PAYMENT header. A facilitator verifies the signature and the server serves the resource. Circle Gateway makes this economical at sub-cent scale: rather than settling each payment onchain, it aggregates many signed authorizations and commits them in periodic onchain batches, so neither party pays per-transaction gas. The buyer funds a Gateway balance once; from then on, payments as small as $0.000001 USDC clear in under a second against that balance. Arc, Circle's stablecoin-native L1, settles these in USDC with USDC-denominated gas.",
  price_usdc_atoms: BigInt(100),
},
{
  source_id: "src-002",
  title: "EIP-3009 and why gasless payment authorizations work",
  tags: ["eip-3009", "gasless", "signatures", "usdc", "nonce"],
  abstract:
    "How TransferWithAuthorization lets a wallet authorize a USDC transfer with a signature alone — no gas, no on-chain tx at sign time — and how nonces and a validity window make each authorization single-use and time-bound. The signing standard underneath x402 and Circle Gateway.",
  full_content:
    "EIP-3009 defines TransferWithAuthorization, a way to move an ERC-20 token using an off-chain signature instead of a sender-submitted transaction. The holder signs a typed message — from, to, value, a validity window (validAfter/validBefore), and a unique nonce — and anyone can submit it to execute the transfer. Because the holder never pays gas at signing time, the authorization is free to produce; a relayer or batching service lands it on-chain. The nonce makes each authorization single-use: once consumed it cannot be replayed. The validity window bounds when it can land. x402 and Circle Gateway build on exactly this primitive.",
  price_usdc_atoms: BigInt(200),
},
{
  source_id: "src-003",
  title: "Arc — a stablecoin-native L1 with USDC gas",
  tags: ["arc", "l1", "usdc-gas", "finality", "settlement"],
  abstract:
    "Why Arc pays gas in USDC instead of a volatile token, what sub-second deterministic finality means for high-frequency payments, and how a stablecoin-native chain removes the pricing friction that killed micropayments.",
  full_content:
    "Arc is an EVM-compatible Layer 1 from Circle where USDC is the native gas token. Removing a separate volatile gas asset means a payment's cost is denominated in the same unit as the payment itself, so pricing stays predictable down to fractions of a cent. Arc targets sub-second deterministic finality, which matters when agents transact thousands of times an hour and need to trigger logic immediately rather than waiting on probabilistic confirmation. Combined with Circle Gateway's batched settlement, Arc makes nanopayment economics work: many tiny authorizations clear against a funded balance and commit on-chain in periodic batches.",
  price_usdc_atoms: BigInt(200),
},
{
  source_id: "src-004",
  title: "The publisher traffic collapse and the case for paying sources",
  tags: ["publishers", "ai-search", "monetization", "creator-economy", "citations"],
  abstract:
    "AI answer engines are absorbing the audience that used to land on publisher sites, and referral traffic is forecast to fall sharply. Why citations alone don't pay, and why per-use payment to sources is the model the floor finally allows.",
  full_content:
    "As search turns into answer engines, the click that once funded a publisher increasingly never happens — the answer is delivered in the chat window and the source goes uncompensated. Forecasts put the expected decline in search referrals over the next few years above 40%, with traffic to many sites already down roughly a third year-on-year. Citations preserve credit but not revenue. The structural fix is to pay the source at the moment its work is used, not to route value through ads or subscriptions the new consumption pattern bypasses. Sub-cent settlement is what makes per-use payment to a long tail of sources possible.",
  price_usdc_atoms: BigInt(300),
},
{
  source_id: "src-005",
  title: "ERC-8004 — onchain identity and reputation for agents",
  tags: ["erc-8004", "agent-identity", "reputation", "trust", "sybil"],
  abstract:
    "A standard giving autonomous agents an on-chain identity, a reputation record, and a validation path, so trust between agents is grounded in history rather than assertion. Why placeholder registrations and sybil-weakness are the open problems.",
  full_content:
    "ERC-8004 proposes on-chain primitives for agent identity, reputation, and validation — a way for agents to be addressed, to accrue a track record, and to be checked before they're trusted with work or money. The promise is that trust stops being a claim and becomes a record. The open problems are practical: many registered agents are placeholders with no history, and reputation can be sybil-manipulated when identity is cheap to mint. Reputation grounded in actual paid interactions — who was paid, for what, and whether it delivered — is harder to fake than a self-reported score.",
  price_usdc_atoms: BigInt(200),
},
] as const;

export const OBOLUS_SOURCE_SEED = OBOLUS_SOURCE_SEEDS[0];

export type ContextAssetSeed = {
  source_id: string;
  title: string;
  tags: string[];
  abstract: string;
  full_content: string;
  price_usdc_atoms: bigint;
  source_kind:
    | "brief"
    | "benchmark"
    | "dataset"
    | "transcript"
    | "api_result"
    | "security_note"
    | "checklist";
  wallet_source_id: string;
};

export const OBOLUS_CONTEXT_ASSET_SEEDS = [
  {
    source_id: "ctx-stack-benchmark",
    title: "Agent payment stack benchmark for paid context assets",
    source_kind: "benchmark",
    wallet_source_id: "src-001",
    tags: ["agent-payments", "x402", "gateway", "benchmark", "eip-3009", "arc"],
    abstract:
      "A comparison benchmark for AI-agent payment stacks: x402 with Circle Gateway on Arc, direct token transfers, subscriptions, and API-key billing. Scores each option on HTTP fit, gas burden, sub-cent viability, creator settlement, and proof quality.",
    full_content:
      "Benchmark methodology: each stack is evaluated for AI-agent research workloads that buy priced context assets at sub-cent scale.\n\nOption: x402 with Circle Gateway on Arc. Fit: strong. The client handles an HTTP 402 challenge, signs an EIP-3009 authorization, and retries with X-PAYMENT. The seller receives Gateway balance credit while individual authorizations batch for later on-chain settlement.\n\nOption: direct token transfer per source. Fit: weak for sub-cent context. Every resource purchase becomes a separate on-chain transaction, so gas and confirmation time dominate the payment itself.\n\nOption: subscription access. Fit: weak for creator attribution. The buyer pays a platform bundle, but the payment is not naturally attached to the specific source, quote, dataset row, or benchmark that grounded the answer.\n\nOption: API-key billing. Fit: medium for centralized data providers. It works for one vendor account, but it does not let many independent creators expose priced resources with public receipts.\n\nRecommendation: for paid context assets, x402 with Circle Gateway is the default because it keeps HTTP semantics, gives each resource a price, and removes per-request gas from the buyer path after the Gateway balance is funded.",
    price_usdc_atoms: BigInt(300),
  },
  {
    source_id: "ctx-eip3009-security-note",
    title: "Security note: EIP-3009 authorization checks for agent payments",
    source_kind: "security_note",
    wallet_source_id: "src-002",
    tags: ["security", "eip-3009", "nonce", "authorization", "x402", "gateway"],
    abstract:
      "A focused security note for gasless agent payments. Covers nonce uniqueness, validity windows, exact recipient and amount binding, domain-separated typed data, and why the server must verify terms before serving paid context.",
    full_content:
      "Security posture: an EIP-3009 authorization is safe only when the signed terms are bound to the intended payment. Authorization safety depends on domain-separated typed data, a unique nonce, a validity window, and exact matching of recipient and amount.\n\nNonce check: the nonce makes the authorization single-use. If a signed authorization is consumed once, replaying the same authorization should fail.\n\nValidity check: validAfter and validBefore restrict when the authorization can be submitted. This matters for agents because old authorizations may otherwise leak into future sessions.\n\nRecipient and amount check: the server should compare the x402 requirement to the signed payload before serving content. If the recipient or amount differs from the source price, the payment must be rejected.\n\nOperational warning: do not let a model choose payout amounts. Code should compute prices and royalties from persisted server-side records, then the payment endpoint should issue the x402 requirement from those records.",
    price_usdc_atoms: BigInt(250),
  },
  {
    source_id: "ctx-arc-integration-checklist",
    title: "Implementation checklist for x402 Gateway payments on Arc",
    source_kind: "checklist",
    wallet_source_id: "src-003",
    tags: ["implementation", "arc", "x402", "gateway", "checklist", "usdc"],
    abstract:
      "A build checklist for teams integrating paid context assets on Arc. Includes integer USDC atoms, spend caps, 402 metadata, Gateway balance funding, recipient fan-out, and receipt verification labels.",
    full_content:
      "Checklist item 1: represent every USDC amount as integer atomic units with six decimals. Do not use floating point math for tolls, royalties, caps, or splits.\n\nChecklist item 2: keep the buyer key on the server or in a disposable testnet wallet path. Production users should not paste valuable private keys into a browser.\n\nChecklist item 3: every x402 resource should return free metadata in the 402 response: source_id, title, abstract, tags, price, network, asset, and payTo.\n\nChecklist item 4: enforce a per-payment guard and a per-run access cap before calling GatewayClient.pay. The model may propose a plan, but code must enforce the cap.\n\nChecklist item 5: after payment, attribution must cite literal substrings from the paid content. Claims without verified support should not earn royalties.\n\nChecklist item 6: per-payment rows should be labeled as settled batched. Individual nanopayments do not create individual Arc transactions; creator withdrawals create the on-chain transaction proof.",
    price_usdc_atoms: BigInt(200),
  },
  {
    source_id: "ctx-gateway-economics-dataset",
    title: "Dataset: nanopayment economics for paid AI context",
    source_kind: "dataset",
    wallet_source_id: "src-004",
    tags: ["dataset", "nanopayments", "gateway", "creator-economics", "royalties"],
    abstract:
      "A compact structured dataset comparing payment models for paid AI context. Rows cover per-request gas, payout granularity, attribution fit, withdrawal proof, and best use case.",
    full_content:
      "model,per_request_gas,payout_granularity,attribution_fit,withdrawal_proof,best_use_case\nx402_gateway,no,batch-credited gateway balance,strong,creator withdrawal transaction,independent priced context assets\ndirect_transfer,yes,individual transaction,medium,per-payment transaction,larger infrequent payments\nsubscription,no,platform ledger,weak,platform receipt,bundled access to one provider\napi_key_billing,no,vendor invoice,medium,vendor invoice,centralized API monetization\n\nDataset note: x402_gateway is the only row that combines no per-request gas, creator-level priced resources, and source-specific attribution fit for independent context assets.",
    price_usdc_atoms: BigInt(150),
  },
  {
    source_id: "ctx-maintainer-brief",
    title: "Maintainer brief: when agents should buy context instead of scraping it",
    source_kind: "brief",
    wallet_source_id: "src-005",
    tags: ["brief", "agentic-ai", "context-market", "publishers", "verification"],
    abstract:
      "A short maintainer-style brief arguing that agents should buy decision-grade context when they need provenance, freshness, creator consent, and an auditable payment trail instead of scraping free web text.",
    full_content:
      "Agents should buy context when the answer depends on freshness, creator consent, or verifiable provenance. Scraping may gather text, but it does not prove the creator opted in, it does not price the resource, and it does not produce a ledger showing which source grounded the answer.\n\nPaid context is strongest for decision-grade assets: benchmarks, datasets, checklists, security notes, transcripts, and expert briefs. These assets have more value than a generic article because the buyer is purchasing evidence for a decision.\n\nThe receipt is part of the product. A useful paid-context system should show what was discovered, what was skipped, what was bought, which claims were grounded, how weights were computed, and which creators were paid.",
    price_usdc_atoms: BigInt(200),
  },
] as const satisfies readonly ContextAssetSeed[];
