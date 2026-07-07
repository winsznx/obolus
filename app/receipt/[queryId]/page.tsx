import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SiteNav } from "@/components/obolus/site-nav";
import { loadReceipt, type ReceiptPayment } from "@/lib/obolus/receipt";
import styles from "./receipt.module.css";

type PageProps = {
  params: Promise<{ queryId: string }>;
};

const particles = Array.from({ length: 84 }, (_, index) => {
  const left = (index * 37) % 100;
  const top = (index * 61) % 100;
  const size = 2 + ((index * 7) % 5);
  const colors = ["#8052ff", "#ffffff", "#ffb829", "#15846e", "#9a9a9a"];
  const shapes = ["circle", "diamond", "square", "triangle"];
  return {
    id: index,
    left,
    top,
    size,
    color: colors[index % colors.length],
    shape: shapes[index % shapes.length],
    opacity: 0.28 + ((index * 11) % 48) / 100,
  };
});

function dateTime(value: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function sectionId(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function Amount({ atoms, usdc }: { atoms: string; usdc: string }) {
  return (
    <span className={styles.amount}>
      <strong>{atoms}</strong>
      <span>{usdc} USDC</span>
    </span>
  );
}

function ReceiptSection({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section} aria-labelledby={sectionId(title)}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h2 id={sectionId(title)} className={styles.sectionTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PaymentRows({ payments }: { payments: ReceiptPayment[] }) {
  return (
    <div className={styles.ledgerRows}>
      {payments.map((payment) => (
        <article key={`${payment.kind}-${payment.source_id}`} className={styles.ledgerRow}>
          <div>
            <p className={styles.rowKicker}>
              {payment.source_id} / {payment.kind}
            </p>
            <h3 className={styles.rowTitle}>{payment.title}</h3>
            <p className={styles.muted}>
              Recipient <span className={styles.mono}>{shortAddress(payment.recipient_wallet)}</span>
            </p>
          </div>
          <div className={styles.moneyCell}>
            <Amount atoms={payment.amount_atoms} usdc={payment.amount_usdc} />
            <span className={styles.statePill}>{payment.verification_label}</span>
          </div>
          <div className={styles.settlementCell}>
            <p className={styles.muted}>Circle settlement</p>
            <p className={styles.mono}>{payment.settlement_id ?? "none"}</p>
            <p className={styles.muted}>{payment.verification_detail}</p>
            {payment.error_message ? (
              <p className={styles.errorText}>{payment.error_message}</p>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}

function GatewayBalanceRows({
  balances,
}: {
  balances: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>["live_gateway_balances"];
}) {
  return (
    <div className={styles.gatewayRows}>
      {balances.map((balance) => (
        <article key={balance.address} className={styles.gatewayRow}>
          <div>
            <p className={styles.rowKicker}>live Gateway balance / via Circle API</p>
            <h3 className={styles.rowTitle}>{balance.source_ids.join(", ")}</h3>
            <p className={styles.muted}>
              Seller <span className={styles.mono}>{balance.address}</span>
            </p>
            <p className={styles.muted}>
              Queried {dateTime(balance.queried_at)} UTC from {balance.attestation_source}.
            </p>
          </div>
          <div className={styles.balanceStats}>
            <div>
              <span>Available</span>
              <Amount atoms={balance.available_atoms} usdc={balance.available_usdc} />
            </div>
            <div>
              <span>Pending batch</span>
              <Amount atoms={balance.pending_batch_atoms} usdc={balance.pending_batch_usdc} />
            </div>
            <div>
              <span>Withdrawing</span>
              <Amount atoms={balance.withdrawing_atoms} usdc={balance.withdrawing_usdc} />
            </div>
            <div>
              <span>Withdrawable</span>
              <Amount atoms={balance.withdrawable_atoms} usdc={balance.withdrawable_usdc} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export default async function ReceiptPage({ params }: PageProps) {
  await connection();
  const { queryId } = await params;
  const receipt = await loadReceipt(queryId);

  if (!receipt) {
    notFound();
  }

  return (
    <main className={styles.page}>
      <SiteNav ctaHref="/research" ctaLabel="New query" />
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>PUBLIC RECEIPT / {receipt.network}</p>
          <h1>{receipt.query}</h1>
          <p className={styles.heroMeta}>
            Query ID <span>{receipt.query_id}</span> / {dateTime(receipt.created_at)} UTC
          </p>
          <div className={styles.primaryStats}>
            <div>
              <span>Total spent</span>
              <strong>{receipt.total_spent_atoms} atoms</strong>
              <em>{receipt.total_spent_usdc} USDC</em>
            </div>
            <div>
              <span>Run status</span>
              <strong>{receipt.status}</strong>
              <em>Persisted ledger</em>
            </div>
          </div>
        </div>
        <div className={styles.particleField} aria-hidden="true">
          {particles.map((particle) => (
            <span
              key={particle.id}
              className={`${styles.particle} ${styles[particle.shape]}`}
              style={{
                left: `${particle.left}%`,
                top: `${particle.top}%`,
                width: `${particle.size}px`,
                height: `${particle.size}px`,
                backgroundColor: particle.shape === "triangle" ? "transparent" : particle.color,
                borderBottomColor: particle.shape === "triangle" ? particle.color : undefined,
                opacity: particle.opacity,
              }}
            />
          ))}
        </div>
      </header>

      <ReceiptSection eyebrow="BUDGET" title="Planned Split">
        <div className={styles.statGrid}>
          <div>
            <span>Budget</span>
            <Amount atoms={receipt.budget_atoms} usdc={receipt.budget_usdc} />
          </div>
          <div>
            <span>Access cap</span>
            <Amount atoms={receipt.access_cap_atoms} usdc={receipt.access_cap_usdc} />
          </div>
          <div>
            <span>Royalty pool</span>
            <Amount atoms={receipt.royalty_pool_atoms} usdc={receipt.royalty_pool_usdc} />
          </div>
          <div>
            <span>Reserve</span>
            <Amount atoms={receipt.reserve_atoms} usdc={receipt.reserve_usdc} />
          </div>
        </div>
      </ReceiptSection>

      <ReceiptSection eyebrow="DECISION TRACE" title="Pay / Skip">
        <div className={styles.traceSummary}>
          <div>
            <span>Discovered</span>
            <strong>{receipt.decisions.length}</strong>
          </div>
          <div>
            <span>Paid tolls</span>
            <strong>{receipt.paid_decisions.length}</strong>
          </div>
          <div>
            <span>Skipped</span>
            <strong>{receipt.skipped_decisions.length}</strong>
          </div>
          <div>
            <span>Budget saved</span>
            <strong>{receipt.budget_saved_atoms} atoms</strong>
          </div>
        </div>
        <div className={styles.decisionList}>
          {receipt.decisions.map((decision) => (
            <article key={decision.source_id} className={styles.decisionRow}>
              <div>
                <p className={styles.rowKicker}>
                  {decision.source_kind_label} / {decision.source_id} /{" "}
                  {decision.decision.toUpperCase()} / relevance {decision.relevance_score}
                </p>
                <h3 className={styles.rowTitle}>{decision.title}</h3>
                <p className={styles.abstract}>{decision.abstract}</p>
                <p className={styles.reason}>{decision.reason}</p>
              </div>
              <div className={styles.decisionMeta}>
                <Amount atoms={decision.price_atoms} usdc={decision.price_usdc} />
                <span>value {decision.estimated_value}</span>
                <span>max {decision.max_worth_paying_atoms} atoms</span>
              </div>
            </article>
          ))}
        </div>
      </ReceiptSection>

      <ReceiptSection eyebrow="ANSWER" title="Synthesized Result">
        <p className={styles.answer}>{receipt.answer}</p>
      </ReceiptSection>

      <ReceiptSection eyebrow="ATTRIBUTION" title="Claim Ledger">
        <div className={styles.claims}>
          {receipt.claims.map((claim, index) => (
            <article key={`${claim.claim}-${index}`} className={styles.claimRow}>
              <p className={styles.claimText}>{claim.claim}</p>
              {claim.supports.map((support) => (
                <blockquote key={`${support.source_id}-${support.quote}`}>
                  <span>{support.source_id}</span>
                  {support.quote}
                </blockquote>
              ))}
            </article>
          ))}
        </div>
        <p className={styles.integrityLine}>
          Substring gate: {receipt.all_quotes_verified ? "all quotes verified" : "quote failure"}
        </p>
      </ReceiptSection>

      <ReceiptSection eyebrow="MONEY LEDGER" title="Access Tolls">
        <PaymentRows payments={receipt.tolls} />
      </ReceiptSection>

      <ReceiptSection eyebrow="MONEY LEDGER" title="Contribution Royalties">
        <div className={styles.weightRows}>
          {receipt.weights.map((weight) => (
            <article key={weight.source_id} className={styles.weightRow}>
              <div>
                <p className={styles.rowKicker}>{weight.source_id}</p>
                <h3 className={styles.rowTitle}>{weight.title}</h3>
              </div>
              <div>
                <span>Weight</span>
                <strong>{weight.weight}</strong>
              </div>
              <div>
                <span>Claim credit</span>
                <strong>{weight.verified_claim_credit_units}</strong>
              </div>
              <Amount atoms={weight.royalty_atoms} usdc={weight.royalty_usdc} />
            </article>
          ))}
        </div>
        <PaymentRows payments={receipt.royalties} />
      </ReceiptSection>

      <ReceiptSection eyebrow="HONESTY PROOFS" title="What Did Not Get Paid">
        <div className={styles.proofGrid}>
          <div>
            <span>Budget saved by skipping</span>
            <strong>{receipt.budget_saved_atoms} atoms</strong>
            <p>{receipt.budget_saved_usdc} USDC remained in the access cap.</p>
          </div>
          <div>
            <span>Toll-only sources</span>
            <strong>{receipt.toll_only_sources.length}</strong>
            {receipt.toll_only_sources.length === 0 ? (
              <p>No paid toll source had zero verified grounding in this run.</p>
            ) : (
              receipt.toll_only_sources.map((source) => (
                <p key={source.source_id}>
                  {source.source_id}: toll only, no royalty.
                </p>
              ))
            )}
          </div>
        </div>
      </ReceiptSection>

      <ReceiptSection eyebrow="VERIFICATION" title="Live Gateway Balances">
        <p className={styles.verificationNote}>{receipt.verification_note}</p>
        <GatewayBalanceRows balances={receipt.live_gateway_balances} />
      </ReceiptSection>

      <ReceiptSection eyebrow="VERIFICATION" title="Batched Settlements">
        <p className={styles.verificationNote}>{receipt.verification_note}</p>
        <PaymentRows payments={[...receipt.tolls, ...receipt.royalties]} />
      </ReceiptSection>
    </main>
  );
}
