import Link from "next/link";
import { SiteNav } from "@/components/obolus/site-nav";
import styles from "./home.module.css";

const receiptHref = "/receipt/qry_5c178f87ef70c9e8f96057b9";

const metrics = [
  { label: "Real x402 tolls", value: "Live" },
  { label: "Distinct creator wallets", value: "Fan-out" },
  { label: "Weighted royalties", value: "Settled" },
  { label: "Public receipts", value: "Verifiable" },
  { label: "Capped agent spending", value: "Enforced" },
];

const problems = [
  {
    title: "Stale context",
    body: "Agents reuse old package names, old RPCs, old examples, deprecated flows, and second-hand summaries.",
  },
  {
    title: "Unpaid owners",
    body: "The people who publish useful benchmarks, guides, security notes, feeds, and datasets rarely get paid when agents rely on them.",
  },
  {
    title: "Weak proof",
    body: "A normal answer does not show what was bought, what was skipped, which claims were grounded, or where the money went.",
  },
];

const steps = [
  {
    step: "01",
    title: "Ask with a budget",
    body: "A human or agent submits a question and spending cap.",
  },
  {
    step: "02",
    title: "Discover context",
    body: "Obolus searches registered articles, benchmarks, feeds, notes, transcripts, API results, and other owned context assets.",
  },
  {
    step: "03",
    title: "Decide pay or skip",
    body: "The agent reasons over relevance, freshness, redundancy, and price.",
  },
  {
    step: "04",
    title: "Pay and acquire",
    body: "Selected assets are unlocked through x402 and Circle Gateway on Arc.",
  },
  {
    step: "05",
    title: "Attribute and settle",
    body: "The final answer maps claims to verbatim quotes and pays royalties by contribution.",
  },
  {
    step: "06",
    title: "Publish receipt",
    body: "Every run creates a portable receipt: decisions, tolls, quotes, weights, royalties, and Gateway proof.",
  },
];

const surfaces = [
  {
    title: "For AI agents",
    body: "Fetch context before acting. Get a compact, quote-backed bundle with payment receipts.",
  },
  {
    title: "For developers",
    body: "Run Obolus before Claude Code, Codex, Cursor, or custom agents to reduce stale implementation details and hallucinated SDK usage.",
  },
  {
    title: "For creators",
    body: "Register owned writing, datasets, protocol notes, benchmarks, or feeds. Earn when agents access and cite your work.",
  },
];

const technologies = [
  {
    title: "x402",
    body: "HTTP-native paid access for context endpoints.",
  },
  {
    title: "Circle Gateway",
    body: "Gasless sub-cent USDC payments and batched settlement.",
  },
  {
    title: "Arc",
    body: "Stablecoin-native settlement for agent payments.",
  },
  {
    title: "Structured agent decisions",
    body: "Pay/skip plans are produced from free metadata before full content is unlocked.",
  },
  {
    title: "Receipts",
    body: "Every run records decisions, settlements, attribution, live Gateway balances, and withdrawal proof.",
  },
];

const useCases = [
  {
    title: "Arc/x402 builders",
    body: "Get fresh implementation context before coding.",
  },
  {
    title: "Protocol teams",
    body: "See which context agents actually buy, skip, cite, and reward.",
  },
  {
    title: "Independent researchers",
    body: "Earn when your work grounds answers.",
  },
  {
    title: "AI agents",
    body: "Buy only the context worth paying for, then explain the decision.",
  },
  {
    title: "Hackathon judges",
    body: "Inspect every decision and payment without needing a live demo call.",
  },
];

const particles = Array.from({ length: 80 }, (_, index) => ({
  id: index,
  left: (index * 37) % 101,
  top: (index * 61) % 101,
  size: 2 + (index % 4),
  opacity: 0.2 + ((index % 7) * 0.08),
}));

function ParticleField() {
  return (
    <div className={styles.particleField} aria-hidden="true">
      {particles.map((particle) => {
        const shape =
          particle.id % 5 === 0
            ? styles.triangle
            : particle.id % 3 === 0
              ? styles.diamond
              : particle.id % 2 === 0
                ? styles.square
                : styles.circle;

        return (
          <span
            key={particle.id}
            className={`${styles.particle} ${shape}`}
            style={{
              left: `${particle.left}%`,
              top: `${particle.top}%`,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              opacity: particle.opacity,
            }}
          />
        );
      })}
    </div>
  );
}

export default function HomePage() {
  return (
    <main className={styles.page}>
      <SiteNav active="home" />

      <header className={styles.hero}>
        <ParticleField />
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <h1>Paid live context for AI agents.</h1>
            <p className={styles.heroSub}>
              Obolus lets agents buy fresh context assets, reason over what is worth paying for, and pay creators when their work grounds an answer.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.btnPrimary} href="/research">
                Run a live query
              </Link>
              <a className={styles.btnSecondary} href="#how-it-works">
                See how it works
              </a>
            </div>
            <div className={styles.proofStrip}>
              <span>x402 context tolls</span>
              <span className={styles.bullet}>&bull;</span>
              <span>Circle Gateway</span>
              <span className={styles.bullet}>&bull;</span>
              <span>Arc testnet USDC</span>
              <span className={styles.bullet}>&bull;</span>
              <span>Quote-verified receipts</span>
            </div>
          </div>
          <div className={styles.heroVisual} aria-hidden="true">
            <div className={styles.traceFlow}>
              <div className={styles.traceNode}>
                <span className={styles.traceLabel}>Context discovered</span>
              </div>
              <div className={styles.traceLine} />
              <div className={styles.traceNode}>
                <span className={styles.traceLabel}>PAY / SKIP reason</span>
              </div>
              <div className={styles.traceLine} />
              <div className={styles.traceNode}>
                <span className={styles.traceLabel}>Toll settled</span>
              </div>
              <div className={styles.traceLine} />
              <div className={styles.traceNode}>
                <span className={styles.traceLabel}>Claim attributed</span>
              </div>
              <div className={styles.traceLine} />
              <div className={styles.traceNode}>
                <span className={styles.traceLabel}>Royalty paid</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className={styles.metricsBand}>
        <div className={styles.metricsInner}>
          {metrics.map((m, i) => (
            <div key={i} className={styles.metricItem}>
              <strong>{m.label}</strong>
              <span>{m.value}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2>Agents hallucinate when context is stale.</h2>
          <p>
            Claude Code, Codex, Cursor, and custom agents can move fast, but they still rely on whatever context they were given. In crypto, documentation, testnets, contract addresses, API behavior, and examples change constantly. Obolus gives agents a paid path to fresh, owned context before they answer or build.
          </p>
        </div>
        <div className={styles.cardGrid}>
          {problems.map((p, i) => (
            <div key={i} className={styles.card}>
              <h3>{p.title}</h3>
              <p>{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" className={styles.sectionAlt}>
        <div className={styles.sectionHeader}>
          <h2>How Obolus works</h2>
        </div>
        <div className={styles.stepsRail}>
          {steps.map((s, i) => (
            <div key={i} className={styles.stepItem}>
              <span className={styles.stepNum}>{s.step}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tracePanelContainer}>
          <div className={styles.tracePanelHeader}>
            <h2>Not a spinner. A visible agent economy.</h2>
            <p>
              Every run exposes the decisions judges need to see: what was discovered, what was paid, what was skipped, what settled in Gateway, and which creators earned royalties.
            </p>
          </div>
          <div className={styles.liveTraceMock}>
            <div className={styles.traceLog}>
              <div className={styles.logItem}>
                <span className={styles.logTime}>00.1s</span>
                <span className={styles.logAction}>DISCOVERY</span>
                <span className={styles.logDetail}>5 candidates found</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>01.2s</span>
                <span className={styles.logAction}>PAY/SKIP</span>
                <span className={styles.logDetail}>ctx-eip3009-note PAY - safety details missing elsewhere</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>01.5s</span>
                <span className={styles.logAction}>PAY/SKIP</span>
                <span className={styles.logDetail}>ctx-agent-guide SKIP - redundant with cheaper context</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>02.3s</span>
                <span className={styles.logAction}>ACQUIRE</span>
                <span className={styles.logDetail}>500 atoms settled, batched, to creator Gateway balance</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>06.8s</span>
                <span className={styles.logAction}>SYNTHESIS</span>
                <span className={styles.logDetail}>answer generated</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>07.1s</span>
                <span className={styles.logAction}>ATTRIBUTION</span>
                <span className={styles.logDetail}>quotes verified</span>
              </div>
              <div className={styles.logItem}>
                <span className={styles.logTime}>07.4s</span>
                <span className={styles.logAction}>ROYALTY</span>
                <span className={styles.logDetail}>60% / 40% split from verified claim graph</span>
              </div>
              <div className={styles.logItemSuccess}>
                <span className={styles.logTime}>07.5s</span>
                <span className={styles.logAction}>RECEIPT</span>
                <span className={styles.logDetail}>ready</span>
              </div>
            </div>
            <Link className={styles.btnPrimarySmall} href="/research">
              Try the live trace
            </Link>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.cardGrid}>
          {surfaces.map((s, i) => (
            <div key={i} className={styles.surfaceCard}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.sectionAlt}>
        <div className={styles.sectionHeader}>
          <h2>Search returns links. Obolus settles knowledge.</h2>
        </div>
        <div className={styles.comparisonGrid}>
          <div className={styles.compareCol}>
            <h3>Normal AI answer</h3>
            <ul>
              <li>no context payment</li>
              <li>no pay/skip reasoning</li>
              <li>no budget discipline</li>
              <li>no creator payout</li>
              <li>no receipt</li>
              <li>stale context risk</li>
            </ul>
          </div>
          <div className={styles.compareColActive}>
            <h3>Obolus</h3>
            <ul>
              <li>budgeted context buying</li>
              <li>visible marginal-value reasoning</li>
              <li>x402 tolls</li>
              <li>contribution-weighted royalties</li>
              <li>Circle settlement ids, live Gateway balances, withdrawal tx proof</li>
              <li>reusable context receipts</li>
            </ul>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2>Built on agent-native payment rails.</h2>
        </div>
        <div className={styles.cardGrid}>
          {technologies.map((t, i) => (
            <div key={i} className={styles.techCard}>
              <h3>{t.title}</h3>
              <p>{t.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="receipts" className={styles.sectionAlt}>
        <div className={styles.receiptContainer}>
          <div className={styles.receiptCopy}>
            <h2>The receipt is the artifact.</h2>
            <p>
              Obolus does not ask users to trust an answer. Each run creates a receipt showing the query, budget, selected context, skipped context with reasons, toll payments, contribution weights, royalties, live Gateway balances, and withdrawal proof.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.btnSecondary} href={receiptHref}>
                Open example receipt
              </Link>
            </div>
          </div>
          <div className={styles.receiptVisual}>
            <div className={styles.receiptMock}>
              <div className={styles.receiptHeader}>
                <strong>RECEIPT</strong>
                <span>ID: qry_5c178...</span>
              </div>
              <div className={styles.receiptRow}>
                <span>Query</span>
                <strong>EIP-3009 gasless...</strong>
              </div>
              <div className={styles.receiptRow}>
                <span>Budget</span>
                <strong>3000 atoms</strong>
              </div>
              <div className={styles.receiptRow}>
                <span>Paid Assets</span>
                <strong>2</strong>
              </div>
              <div className={styles.receiptRow}>
                <span>Skipped Assets</span>
                <strong>1</strong>
              </div>
              <div className={styles.receiptRow}>
                <span>Royalties</span>
                <strong>1800 atoms</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="use-cases" className={styles.section}>
        <div className={styles.cardGrid3}>
          {useCases.map((u, i) => (
            <div key={i} className={styles.useCaseCard}>
              <h3>{u.title}</h3>
              <p>{u.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.finalCta}>
        <h2>Run a query. Watch the agent spend.</h2>
        <p>Obolus turns context into a paid, cited, inspectable workflow.</p>
        <div className={styles.heroActionsCenter}>
          <Link className={styles.btnPrimary} href="/research">
            Launch app
          </Link>
          <Link className={styles.btnSecondary} href={receiptHref}>
            View proof
          </Link>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerTop}>
          <Link className={styles.footerBrand} href="/">
            <span className={styles.mark} aria-hidden="true" />
            Obolus
          </Link>
          <p className={styles.footerTagline}>Paid live context and quote-verified receipts for AI agents.</p>
        </div>
        <div className={styles.footerLinks}>
          <Link href="/research">Research</Link>
          <Link href={receiptHref}>Receipt</Link>
          <Link href="/demovideo">Demo video</Link>
          <Link href="/stats">Stats</Link>
          <Link href="/docs">Docs</Link>
          <a href="https://x.com/obolusxyz" target="_blank" rel="noreferrer">
            X @obolusxyz
          </a>
          <a href="https://github.com/winsznx/obolus" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
        <div className={styles.footerNote}>
          Built for Lepton on Arc using x402, Circle Gateway, and USDC.
        </div>
      </footer>
    </main>
  );
}
