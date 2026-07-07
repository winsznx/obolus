import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SiteNav } from "@/components/obolus/site-nav";
import type { GatewayBalanceSnapshot } from "@/lib/obolus/gateway-balances";
import {
  loadCreatorDashboard,
  type CreatorPayment,
  type CreatorWithdrawal,
} from "@/lib/obolus/creator-dashboard";
import { VERIFICATION_MECHANISM_NOTE } from "@/lib/obolus/verification-links";
import styles from "./creator.module.css";

type PageProps = {
  params: Promise<{ wallet: string }>;
};

const particles = Array.from({ length: 78 }, (_, index) => {
  const colors = ["#8052ff", "#ffffff", "#ffb829", "#15846e", "#9a9a9a"];
  const shapes = ["circle", "diamond", "square", "triangle"];
  return {
    id: index,
    left: (index * 41) % 100,
    top: (index * 67) % 100,
    size: 2 + ((index * 5) % 5),
    color: colors[index % colors.length],
    shape: shapes[index % shapes.length],
    opacity: 0.24 + ((index * 13) % 50) / 100,
  };
});

function dateTime(value: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function shortId(value: string) {
  if (value.length <= 16) return value;
  return `${value.slice(0, 10)}...${value.slice(-6)}`;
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

function LiveGatewayBalance({
  balance,
}: {
  balance: GatewayBalanceSnapshot;
}) {
  return (
    <div className={styles.gatewayBalance}>
      <div>
        <p className={styles.rowKicker}>live Gateway balance / via Circle API</p>
        <h3 className={styles.rowTitle}>{balance.address}</h3>
        <p className={styles.muted}>
          Queried {dateTime(balance.queried_at)} UTC from {balance.attestation_source}.
        </p>
      </div>
      <div className={styles.gatewayStats}>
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
    </div>
  );
}

function CreatorSection({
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

function PaymentLine({ payment }: { payment: CreatorPayment }) {
  return (
    <article className={styles.paymentLine}>
      <div>
        <p className={styles.rowKicker}>
          {payment.source_id} / {payment.kind}
        </p>
        <h3 className={styles.rowTitle}>{payment.source_title}</h3>
      </div>
      <Amount atoms={payment.amount_atoms} usdc={payment.amount_usdc} />
      <div className={styles.settlementCell}>
        <span className={styles.statePill}>{payment.verification_label}</span>
        <p className={styles.mono}>{payment.settlement_id ?? "none"}</p>
        <p className={styles.muted}>{payment.verification_detail}</p>
      </div>
    </article>
  );
}

function WithdrawalLine({ withdrawal }: { withdrawal: CreatorWithdrawal }) {
  return (
    <article className={styles.ledgerRow}>
      <div>
        <p className={styles.rowKicker}>
          {withdrawal.status} / {dateTime(withdrawal.created_at)} UTC
        </p>
        <h3 className={styles.rowTitle}>Gateway withdrawal</h3>
        <p className={styles.muted}>Payout wallet {withdrawal.payout_wallet}</p>
      </div>
      <Amount atoms={withdrawal.amount_atoms} usdc={withdrawal.amount_usdc} />
      <div className={styles.settlementCell}>
        <span className={styles.statePill}>{withdrawal.destination_chain}</span>
        <p className={styles.mono}>{withdrawal.tx_hash ?? "pending"}</p>
        {withdrawal.tx_url ? (
          <a href={withdrawal.tx_url} target="_blank" rel="noreferrer">
            Arc Testnet transaction
          </a>
        ) : (
          <p className={styles.muted}>No on-chain transaction yet.</p>
        )}
      </div>
    </article>
  );
}

export default async function CreatorPage({ params }: PageProps) {
  await connection();
  const { wallet } = await params;
  const creator = await loadCreatorDashboard(wallet);

  if (!creator) {
    notFound();
  }

  return (
    <main className={styles.page}>
      <SiteNav active="studio" ctaHref="/research" ctaLabel="Run research" />
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>PUBLIC CREATOR LEDGER / ARC TESTNET</p>
          <h1>{creator.short_wallet}</h1>
          <p className={styles.heroMeta}>
            Creator wallet <span>{creator.wallet}</span>
          </p>
          <div className={styles.primaryStats}>
            <div>
              <span>Total earned</span>
              <strong>{creator.total_atoms} atoms</strong>
              <em>{creator.total_usdc} USDC</em>
            </div>
            <div>
              <span>AI citations</span>
              <strong>{creator.citation_count}</strong>
              <em>Royalty-bearing groundings</em>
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

      <CreatorSection eyebrow="EARNINGS" title="Tolls And Royalties">
        <div className={styles.statGrid}>
          <div>
            <span>Tolls</span>
            <Amount atoms={creator.toll_atoms} usdc={creator.toll_usdc} />
          </div>
          <div>
            <span>Royalties</span>
            <Amount atoms={creator.royalty_atoms} usdc={creator.royalty_usdc} />
          </div>
          <div>
            <span>Sources owned</span>
            <strong>{creator.source_count}</strong>
          </div>
          <div>
            <span>Accessed</span>
            <strong>{creator.access_count}</strong>
          </div>
          <div>
            <span>Cited / grounded</span>
            <strong>{creator.citation_count}</strong>
          </div>
        </div>
        <div className={styles.sourceList}>
          {creator.sources.map((source) => (
            <article key={source.source_id}>
              <p className={styles.rowKicker}>{source.source_id}</p>
              <h3 className={styles.rowTitle}>{source.title}</h3>
            </article>
          ))}
        </div>
      </CreatorSection>

      <CreatorSection eyebrow="CIRCLE API" title="Live Gateway Balance">
        <LiveGatewayBalance balance={creator.live_gateway_balance} />
      </CreatorSection>

      <CreatorSection eyebrow="ON-CHAIN PROOF" title="Withdrawals">
        <p className={styles.verificationNote}>
          The creator signs the Gateway withdrawal intent; a funded test gas payer can relay
          the Arc mint transaction. The withdrawal moves earned Gateway balance to the payout
          wallet without depositing external funds into the creator balance.
        </p>
        {creator.withdrawals.length === 0 ? (
          <p className={styles.verificationNote}>
            No withdrawal transaction has been recorded for this creator wallet yet.
          </p>
        ) : (
          <div className={styles.paymentList}>
            {creator.withdrawals.map((withdrawal) => (
              <WithdrawalLine key={withdrawal.id} withdrawal={withdrawal} />
            ))}
          </div>
        )}
      </CreatorSection>

      <CreatorSection eyebrow="SHARE CARD" title="Creator Proof">
        <div className={styles.shareCard}>
          <p className={styles.shareKicker}>OBOLUS CREATOR PROOF</p>
          <h2>{creator.share_card_text}</h2>
          <div className={styles.shareStats}>
            <span>{creator.short_wallet}</span>
            <span>{creator.access_count} accesses</span>
            <span>{creator.royalty_usdc} USDC royalties</span>
          </div>
        </div>
      </CreatorSection>

      <CreatorSection eyebrow="RECENT ACTIVITY" title="Paid Query Runs">
        <div className={styles.activityList}>
          {creator.recent_activity.map((activity) => (
            <article key={activity.query_id} className={styles.activityRow}>
              <div className={styles.activityHead}>
                <div>
                  <p className={styles.rowKicker}>
                    {activity.kinds_label} / {dateTime(activity.latest_at)} UTC
                  </p>
                  <h3 className={styles.rowTitle}>{activity.query}</h3>
                </div>
                <div className={styles.activityAmount}>
                  <Amount atoms={activity.amount_atoms} usdc={activity.amount_usdc} />
                  <Link href={activity.receipt_url}>Open receipt</Link>
                </div>
              </div>
              <div className={styles.miniLedger}>
                {activity.payments.map((payment) => (
                  <PaymentLine
                    key={`${payment.query_id}-${payment.source_id}-${payment.kind}`}
                    payment={payment}
                  />
                ))}
              </div>
            </article>
          ))}
        </div>
      </CreatorSection>

      <CreatorSection eyebrow="VERIFICATION" title="Payment Evidence">
        <p className={styles.verificationNote}>{VERIFICATION_MECHANISM_NOTE}</p>
        <div className={styles.paymentList}>
          {creator.payments.map((payment) => (
            <article
              key={`${payment.query_id}-${payment.source_id}-${payment.kind}`}
              className={styles.ledgerRow}
            >
              <div>
                <p className={styles.rowKicker}>
                  {payment.kind} / {shortId(payment.query_id)}
                </p>
                <h3 className={styles.rowTitle}>{payment.source_title}</h3>
                <p className={styles.muted}>
                  Receipt <Link href={`/receipt/${payment.query_id}`}>{payment.query_id}</Link>
                </p>
              </div>
              <Amount atoms={payment.amount_atoms} usdc={payment.amount_usdc} />
              <div className={styles.settlementCell}>
                <span className={styles.statePill}>{payment.verification_label}</span>
                <p className={styles.mono}>{payment.settlement_id ?? "none"}</p>
                <p className={styles.muted}>{payment.verification_detail}</p>
              </div>
            </article>
          ))}
        </div>
      </CreatorSection>
    </main>
  );
}
