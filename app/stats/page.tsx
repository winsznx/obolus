import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { SiteNav } from "@/components/obolus/site-nav";
import { loadProductStats, type ProductStats } from "@/lib/obolus/stats";
import styles from "./stats.module.css";

export const metadata: Metadata = {
  title: "Live Stats | Obolus",
  description:
    "Real usage counters from the Obolus production database: research runs, nanopayments settled, USDC paid to creators, and budget saved by skipping.",
};

export default async function StatsPage() {
  await connection();

  let stats: ProductStats | null = null;
  try {
    stats = await loadProductStats();
  } catch {
    stats = null;
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <SiteNav active="stats" />

        <header className={styles.header}>
          <p className={styles.eyebrow}>OBOLUS / LIVE STATS</p>
          <h1>Real numbers, read live.</h1>
          <p className={styles.lede}>
            Every counter on this page comes straight from the production database at request
            time. Nothing is projected or padded: payments settle through Circle Gateway on Arc
            Testnet, and every one is traceable through a public receipt.
          </p>
        </header>

        {stats ? (
          <>
            <section className={styles.grid} aria-label="Usage counters">
              <div className={styles.tile}>
                <span>Research runs</span>
                <strong>{stats.research_runs}</strong>
              </div>
              <div className={styles.tile}>
                <span>Nanopayments settled</span>
                <strong>{stats.nanopayments_paid}</strong>
              </div>
              <div className={`${styles.tile} ${styles.moneyTile}`}>
                <span>USDC paid to sources</span>
                <strong>{stats.usdc_paid}</strong>
              </div>
              <div className={styles.tile}>
                <span>Access tolls paid</span>
                <strong>{stats.tolls_paid}</strong>
              </div>
              <div className={styles.tile}>
                <span>Citation royalties paid</span>
                <strong>{stats.royalties_paid}</strong>
              </div>
              <div className={styles.tile}>
                <span>Creator wallets earning</span>
                <strong>{stats.distinct_recipients}</strong>
              </div>
              <div className={styles.tile}>
                <span>Registered context assets</span>
                <strong>{stats.registered_sources}</strong>
              </div>
              <div className={styles.tile}>
                <span>Sources skipped by the agent</span>
                <strong>{stats.skipped_decisions}</strong>
              </div>
              <div className={styles.tile}>
                <span>Budget saved by skipping (USDC)</span>
                <strong>{stats.budget_saved_usdc}</strong>
              </div>
              <div className={styles.tile}>
                <span>On-chain withdrawals</span>
                <strong>{stats.onchain_withdrawals}</strong>
              </div>
            </section>

            <p className={styles.note}>
              Skips are a feature, not a failure: the agent refuses to spend budget on sources
              that will not ground the answer, and the saved budget concentrates on the sources
              that do. Batched nanopayments do not each have their own transaction hash; the
              verification story is Gateway settlement plus on-chain withdrawals.
            </p>
          </>
        ) : (
          <section className={styles.unavailable} aria-label="Stats unavailable">
            <p className={styles.eyebrow}>Temporarily unavailable</p>
            <h2>The live counters could not be read.</h2>
            <p>
              The database read failed for this request. Refresh to retry — no cached or
              estimated numbers are shown in place of real ones.
            </p>
          </section>
        )}

        <div className={styles.actions}>
          <Link className={styles.primaryLink} href="/research">
            Add to the numbers
          </Link>
          <Link className={styles.outlineLink} href="/docs">
            How to verify them
          </Link>
        </div>
      </div>
    </main>
  );
}
