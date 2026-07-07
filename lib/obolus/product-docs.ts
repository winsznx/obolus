export type ProductDocBlock = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  code?: string;
};

export type ProductDocSection = {
  slug: string;
  kicker: string;
  title: string;
  summary: string;
  blocks: ProductDocBlock[];
  links?: Array<{ label: string; href: string }>;
};

export const productDocSections: ProductDocSection[] = [
  {
    slug: "overview",
    kicker: "Start here",
    title: "What Obolus does",
    summary:
      "Obolus answers questions by paying creator-owned context assets when the agent reads and cites them.",
    blocks: [
      {
        heading: "The product in one run",
        paragraphs: [
          "A person asks a question and sets a testnet USDC budget. The agent searches the registered corpus, reads only free metadata first, decides which assets are worth buying, pays selected assets through x402 on Arc Testnet, generates a grounded answer, verifies claim-level quotes, and pays citation royalties to the assets that actually grounded the answer.",
          "The visible object is the receipt: query, decisions, quotes, weights, tolls, royalties, live Gateway balances, and withdrawal proof where available.",
        ],
      },
      {
        heading: "What a context asset can be",
        paragraphs: [
          "The registry is not limited to articles. An asset can be an article, expert brief, benchmark, dataset, transcript, API result, security note, implementation checklist, market memo, or niche research artifact, as long as the creator owns or is authorized to monetize it.",
          "The useful unit is paid context: something an agent can evaluate from free metadata, buy through x402, use to ground claims, and leave behind as a receipt-backed earning event for the creator.",
        ],
      },
      {
        heading: "Why it is not general search",
        paragraphs: [
          "The agent cannot answer every internet question. It can only answer from assets that creators have registered and priced. If the current corpus is off-topic, the correct behavior is to skip assets and refuse to synthesize an unsupported answer.",
        ],
      },
      {
        heading: "What makes it agentic",
        bullets: [
          "It makes a pay/skip decision under an access cap before reading full content.",
          "It reasons about redundancy, relevance, price, and marginal value.",
          "It attributes claims after synthesis and routes royalty money by verified contribution.",
          "It exposes those decisions live and again on a public receipt.",
        ],
      },
    ],
    links: [
      { label: "Run research", href: "/" },
      { label: "Creator studio", href: "/studio" },
    ],
  },
  {
    slug: "researchers",
    kicker: "For askers",
    title: "How to run a query",
    summary:
      "Use the research front door to ask a question, choose a budget, and watch the payment trace.",
    blocks: [
      {
        heading: "Normal flow",
        bullets: [
          "Open the research page.",
          "Enter a question that the registered corpus can plausibly answer.",
          "Set a budget in USDC atoms. One USDC is 1,000,000 atoms.",
          "Run the query and watch discovery, pay/skip, tolls, synthesis, attribution, and royalties.",
          "Open the receipt when the run completes.",
        ],
      },
      {
        heading: "Funding modes",
        paragraphs: [
          "Sponsored mode uses the central Obolus Arc Testnet buyer wallet. This keeps the public demo low-friction and is protected by rate limits and spend caps.",
          "Test wallet mode is for reviewers who want their own disposable Arc Testnet wallet to pay. It is still testnet only and is not production custody.",
        ],
      },
      {
        heading: "When no answer appears",
        paragraphs: [
          "If the pay/skip step finds only off-topic assets, the app will not pay and will not invent a grounded answer. That is expected. Add or ingest assets for the topic, then run the query again.",
        ],
      },
    ],
    links: [{ label: "Open research", href: "/" }],
  },
  {
    slug: "creators",
    kicker: "For creators",
    title: "How creators get paid",
    summary:
      "Creators register owned context assets, set a toll price, and earn when the agent reads or cites their work.",
    blocks: [
      {
        heading: "Creator onboarding",
        bullets: [
          "Open the creator studio.",
          "Create or connect a testnet creator wallet.",
          "Register a creator profile label.",
          "Submit an owned URL or owned text and choose the asset kind: article, brief, benchmark, dataset, transcript, API result, security note, checklist, or related niche context.",
          "Set the toll price in USDC atoms.",
          "Share the public creator page for that wallet.",
        ],
      },
      {
        heading: "Earnings",
        paragraphs: [
          "A toll is paid when the agent buys access to the asset. A royalty is paid only when verified answer claims are grounded in that asset.",
          "A paid asset that grounds no verified claim keeps the toll but receives no royalty. The receipt shows this explicitly.",
        ],
      },
      {
        heading: "Ownership boundary",
        paragraphs: [
          "The current build is for opt-in creator-owned material. It must not be used to scrape third-party or paywalled content and map it to a wallet the creator does not control.",
        ],
      },
    ],
    links: [{ label: "Open studio", href: "/studio" }],
  },
  {
    slug: "payments",
    kicker: "Money path",
    title: "x402 tolls and citation royalties",
    summary:
      "Both access tolls and royalties use the same Circle Gateway x402 purchase path on Arc Testnet.",
    blocks: [
      {
        heading: "Toll purchase",
        paragraphs: [
          "The source endpoint returns HTTP 402 with payment requirements. The buyer signs an EIP-3009 authorization, retries with `X-PAYMENT`, the facilitator verifies it, and the endpoint returns the paid content.",
        ],
      },
      {
        heading: "Royalty purchase",
        paragraphs: [
          "A royalty is modeled as a citation-license resource purchase. The endpoint derives the royalty amount server-side from persisted contribution weights. The buyer cannot choose a payout amount.",
        ],
      },
      {
        heading: "Budget rules",
        bullets: [
          "Default split: 30 percent access cap, 60 percent royalty pool, 10 percent reserve.",
          "All amounts are integer USDC atoms.",
          "Per-payment and per-run caps are enforced before signing.",
          "Rounding remainder goes deterministically to the top-weighted source so the royalty sum closes exactly.",
        ],
      },
    ],
  },
  {
    slug: "attribution",
    kicker: "Integrity",
    title: "Claims, quotes, and weights",
    summary:
      "The model may propose attribution, but code verifies quotes and computes contribution weights.",
    blocks: [
      {
        heading: "Two separate steps",
        paragraphs: [
          "Synthesis is creative and writes the answer from paid source material. Attribution is deterministic and asks for atomic claims, source ids, and verbatim supporting quotes.",
          "Those two steps are split because money should not ride on unconstrained prose.",
        ],
      },
      {
        heading: "Substring gate",
        paragraphs: [
          "Every supporting quote must be an exact substring of the stored paid source text. If the model changes a word, invents a quote, or cites unpaid material, that edge is rejected and contributes no weight.",
        ],
      },
      {
        heading: "Weighting",
        paragraphs: [
          "Weights are computed in code from the verified claim-to-source graph. The LLM never outputs payout weights or payout amounts.",
        ],
      },
    ],
  },
  {
    slug: "verification",
    kicker: "Proof",
    title: "What a receipt proves",
    summary:
      "Receipts show decisions and money movement without pretending every nanopayment has its own transaction hash.",
    blocks: [
      {
        heading: "What is shown",
        bullets: [
          "The query, budget, and planned split.",
          "Every pay/skip decision and its reason.",
          "The answer and claim-level supporting quotes.",
          "Toll and royalty ledgers with settlement ids.",
          "Live creator Gateway balances from Circle's balance API.",
          "Creator withdrawal transactions when a Gateway balance is withdrawn on-chain.",
        ],
      },
      {
        heading: "What is not claimed",
        paragraphs: [
          "Circle Gateway batches nanopayments. An individual toll or royalty does not have its own Arc transaction hash. The app labels those rows as settled or pending batched payments and uses live Gateway balances plus withdrawal transactions as the verification story.",
        ],
      },
    ],
  },
  {
    slug: "architecture",
    kicker: "Engineering",
    title: "System architecture",
    summary:
      "The app is a Next.js and Supabase product built on Circle's Arc nanopayments reference flow.",
    blocks: [
      {
        heading: "Core components",
        bullets: [
          "Context asset registry and asset chunks in Postgres/Supabase.",
          "Discovery over free metadata.",
          "Pay/skip planner with structured LLM output.",
          "x402-gated source and citation-license endpoints.",
          "Acquire, synthesize, attribute, weight, and settle libraries.",
          "Public receipt and creator dashboard renderers.",
        ],
      },
      {
        heading: "Persistence",
        paragraphs: [
          "Runs, decisions, payments, syntheses, contribution weights, creator profiles, source chunks, and withdrawals are persisted so pages render from data instead of re-running the pipeline.",
        ],
      },
      {
        heading: "Read the engineering doc",
        paragraphs: [
          "The root architecture document includes table names, idempotency rules, payment flow, and scale limits.",
        ],
      },
    ],
    links: [{ label: "Architecture docs", href: "/docs/architecture" }],
  },
  {
    slug: "security",
    kicker: "Threat model",
    title: "Security and adversarial tests",
    summary:
      "The prototype is testnet-only, but the money and attribution invariants are treated as real.",
    blocks: [
      {
        heading: "Hard boundaries",
        bullets: [
          "Never use mainnet private keys.",
          "Never commit `.env.local`.",
          "Do not treat browser test wallets as production custody.",
          "Creator withdrawals are currently signed by a server-side seller key, not self-custodially; production would move withdrawal signing to the creator's own browser wallet.",
          "Do not claim an asset is creator-owned without opt-in or review.",
        ],
      },
      {
        heading: "Adversarial cases",
        bullets: [
          "Off-topic assets must be skipped.",
          "Prompt injection inside source content must not affect payouts.",
          "Non-substring quotes must be rejected.",
          "Re-running a query step must not double-pay.",
          "Per-payment rows must not fabricate transaction hashes.",
        ],
      },
      {
        heading: "Root docs",
        paragraphs: [
          "Security and adversarial testing docs in the repository root list the checks to run before demos.",
        ],
      },
    ],
    links: [
      { label: "Security docs", href: "/docs/security" },
      { label: "Testing scope", href: "/docs/testing" },
    ],
  },
  {
    slug: "testing",
    kicker: "Adversarial review",
    title: "How to test the claims",
    summary:
      "Use these checks to prove the app is not paying irrelevant sources, inventing quotes, or overstating verification.",
    blocks: [
      {
        heading: "Demo gate",
        paragraphs: [
          "Before a serious demo, run lint, build, the attribution substring test, one on-topic paid query, and one off-topic query that should skip every asset.",
        ],
        code: "npm run obolus:test:attribution\nnpm run lint\nnpm run build",
      },
      {
        heading: "Behavior to verify",
        bullets: [
          "Off-topic assets are skipped with specific reasons.",
          "Redundant assets can be skipped even when budget is available.",
          "The access cap is enforced in code if the model over-selects.",
          "Acquire and settle are idempotent for the same query.",
          "One asset failure does not abort the whole run.",
          "Prompt injection inside source content cannot set weights or payouts.",
          "A changed quote is rejected by the substring gate.",
          "Payment rows show batched settlement honestly and do not fabricate transaction hashes.",
        ],
      },
      {
        heading: "Evidence to save",
        bullets: [
          "Receipt URL and query id.",
          "Creator dashboard URLs.",
          "Pay/skip reasons.",
          "Verified claim quotes.",
          "Toll and royalty settlement ids.",
          "Live Gateway balances.",
          "Withdrawal transaction hash when a creator withdraws earnings on-chain.",
        ],
      },
    ],
  },
  {
    slug: "limits",
    kicker: "Truth in scope",
    title: "Current limits",
    summary:
      "The build proves the loop, but open production onboarding needs stronger controls.",
    blocks: [
      {
        heading: "Known limits",
        bullets: [
          "The corpus is curated and small until more creators register owned assets.",
          "Creator ownership proof is not fully permissionless yet.",
          "Open registration needs stronger account, domain, or artifact ownership checks before scaling beyond a curated cohort.",
          "The run execution path should move to a durable queue for production.",
          "Semantic entailment checks are still a next layer beyond literal substring verification.",
          "Sponsored mode spends a central testnet wallet and needs persistent rate limits before public scale.",
        ],
      },
      {
        heading: "What scales next",
        paragraphs: [
          "The useful next work is not a new payment mechanism. It is creator ownership verification, a larger opted-in source cohort, durable run orchestration, and stricter abuse controls.",
        ],
      },
    ],
  },
];

export function getProductDoc(slug: string) {
  return productDocSections.find((section) => section.slug === slug);
}
