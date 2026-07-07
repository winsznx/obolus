"use client";

import Link from "next/link";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SiteNav } from "@/components/obolus/site-nav";
import styles from "./research.module.css";

type TraceEvent =
  | {
      type: "start";
      query_id: string;
      query: string;
      budget_atoms: string;
      budget_usdc: string;
      max_run_budget_atoms: string;
      funding_mode: "sponsored" | "testnet_wallet";
    }
  | {
      type: "balance_before";
      buyer_address: string;
      available_atoms: string;
      available_usdc: string;
    }
  | { type: "discovery"; candidate_count: number; source_ids: string[] }
  | {
      type: "pay_skip";
      decisions: Array<{
        source_id: string;
        title: string;
        source_kind: string;
        decision: "pay" | "skip";
        reason: string;
        price_atoms: string;
        relevance_score: number;
      }>;
      final_pay_list: string[];
    }
  | {
      type: "acquire";
      payment: {
        source_id: string;
        title: string;
        amount_atoms: string;
        recipient_wallet: string;
        settlement_id: string | null;
        status: string;
        error?: string;
      };
    }
  | { type: "synthesis"; answer: string }
  | {
      type: "attribution";
      claim_count: number;
      all_quotes_verified: boolean;
      claims: Array<{
        claim: string;
        supports: Array<{ source_id: string; quote: string }>;
      }>;
    }
  | {
      type: "weights";
      royalty_pool_atoms: string;
      weights: Array<{
        source_id: string;
        title: string;
        weight: string;
        royalty_atoms: string;
      }>;
    }
  | {
      type: "settle";
      royalty: {
        source_id: string;
        title: string;
        amount_atoms: string;
        recipient_wallet: string;
        settlement_id: string | null;
        status: string;
        error?: string;
      };
    }
  | {
      type: "balance_after";
      buyer_address: string;
      available_atoms: string;
      available_usdc: string;
      debit_atoms: string;
      debit_usdc: string;
    }
  | {
      type: "complete";
      query_id: string;
      receipt_url: string;
      answer: string;
      total_toll_spend_atoms: string;
      total_royalty_spend_atoms: string;
      total_spend_atoms: string;
    }
  | { type: "error"; message: string };

type DirectorySource = {
  source_id: string;
  title: string;
  abstract: string;
  tags: string[];
  price_atoms: string;
  price_usdc: string;
  author_wallet: string;
  source_kind: string;
  source_kind_label: string;
  chunk_count: number;
  sample_question: string;
};

type TestWalletBalance = {
  available_atoms: string;
  pending_batch_atoms: string;
  credit_total_atoms: string;
  available_usdc: string;
  credit_total_usdc: string;
};

const particles = Array.from({ length: 90 }, (_, index) => {
  const colors = ["#8052ff", "#ffffff", "#ffb829", "#15846e", "#9a9a9a"];
  const shapes = ["circle", "diamond", "square", "triangle"];
  return {
    id: index,
    left: (index * 43) % 100,
    top: (index * 67) % 100,
    size: 2 + ((index * 5) % 5),
    color: colors[index % colors.length],
    shape: shapes[index % shapes.length],
    opacity: 0.24 + ((index * 13) % 50) / 100,
  };
});

function atomsToUsdcText(value: string) {
  if (!/^\d+$/.test(value)) return "0";
  const atoms = BigInt(value);
  const whole = atoms / BigInt(1_000_000);
  const fraction = atoms % BigInt(1_000_000);
  if (fraction === BigInt(0)) return whole.toString();
  return `${whole.toString()}.${fraction.toString().padStart(6, "0").replace(/0+$/, "")}`;
}

function shortAddress(address: string) {
  if (!address.startsWith("0x") || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function eventTitle(event: TraceEvent) {
  switch (event.type) {
    case "start":
      return "Run opened";
    case "balance_before":
      return "Buyer balance before";
    case "discovery":
      return "Discovery";
    case "pay_skip":
      return "Pay / skip";
    case "acquire":
      return "Access toll";
    case "synthesis":
      return "Synthesis";
    case "attribution":
      return "Attribution";
    case "weights":
      return "Contribution weights";
    case "settle":
      return "Royalty";
    case "balance_after":
      return "Buyer balance after";
    case "complete":
      return "Complete";
    case "error":
      return "Run error";
  }
}

function TraceBody({ event }: { event: TraceEvent }) {
  if (event.type === "start") {
    return (
      <p>
        {event.query_id} / budget {event.budget_atoms} atoms ({event.budget_usdc} USDC)
        {" / "}
        {event.funding_mode === "testnet_wallet"
          ? "disposable testnet wallet"
          : "sponsored Obolus wallet"}
      </p>
    );
  }

  if (event.type === "balance_before") {
    return (
      <p>
        {shortAddress(event.buyer_address)} had {event.available_atoms} atoms available.
      </p>
    );
  }

  if (event.type === "discovery") {
    return (
      <p>
        {event.candidate_count} candidates found: {event.source_ids.join(", ")}.
      </p>
    );
  }

  if (event.type === "pay_skip") {
    return (
      <div className={styles.reasonList}>
        {event.decisions.map((decision) => (
          <div key={decision.source_id}>
            <strong>
              {decision.source_kind} / {decision.source_id} / {decision.decision.toUpperCase()} /{" "}
              {decision.price_atoms} atoms
            </strong>
            <p>{decision.reason}</p>
          </div>
        ))}
      </div>
    );
  }

  if (event.type === "acquire") {
    return (
      <p>
        {event.payment.source_id} {event.payment.status} toll of {event.payment.amount_atoms} atoms
        to {shortAddress(event.payment.recipient_wallet)}. Settlement{" "}
        {event.payment.settlement_id ?? event.payment.error ?? "pending"}.
      </p>
    );
  }

  if (event.type === "synthesis") {
    return <p>{event.answer}</p>;
  }

  if (event.type === "attribution") {
    return (
      <div className={styles.reasonList}>
        <p>
          {event.claim_count} claims mapped. Quotes verified:{" "}
          {event.all_quotes_verified ? "yes" : "some rejected"}.
        </p>
        {event.claims.slice(0, 5).map((claim, index) => (
          <div key={`${claim.claim}-${index}`}>
            <strong>{claim.claim}</strong>
            {claim.supports.map((support) => (
              <p key={`${support.source_id}-${support.quote}`}>
                {support.source_id}: {support.quote}
              </p>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (event.type === "weights") {
    return (
      <div className={styles.reasonList}>
        <p>Royalty pool: {event.royalty_pool_atoms} atoms.</p>
        {event.weights.map((weight) => (
          <div key={weight.source_id}>
            <strong>
              {weight.source_id}: weight {weight.weight}
            </strong>
            <p>{weight.royalty_atoms} atoms planned for {weight.title}.</p>
          </div>
        ))}
      </div>
    );
  }

  if (event.type === "settle") {
    return (
      <p>
        {event.royalty.source_id} {event.royalty.status} royalty of{" "}
        {event.royalty.amount_atoms} atoms to {shortAddress(event.royalty.recipient_wallet)}.
        Settlement {event.royalty.settlement_id ?? event.royalty.error ?? "pending"}.
      </p>
    );
  }

  if (event.type === "balance_after") {
    return (
      <p>
        {shortAddress(event.buyer_address)} now has {event.available_atoms} atoms. Debit{" "}
        {event.debit_atoms} atoms ({event.debit_usdc} USDC).
      </p>
    );
  }

  if (event.type === "complete") {
    return (
      <p>
        Total spend {event.total_spend_atoms} atoms. Receipt{" "}
        <Link href={event.receipt_url}>{event.receipt_url}</Link>.
      </p>
    );
  }

  return <p>{event.message}</p>;
}

export default function ResearchClient() {
  const [query, setQuery] = useState("what makes EIP-3009 authorizations safe");
  const [budgetAtoms, setBudgetAtoms] = useState("3000");
  const [fundingMode, setFundingMode] = useState<"sponsored" | "testnet_wallet">("sponsored");
  const [testWalletPrivateKey, setTestWalletPrivateKey] = useState("");
  const [testWalletAddress, setTestWalletAddress] = useState("");
  const [testWalletBalance, setTestWalletBalance] = useState<TestWalletBalance | null>(null);
  const [depositing, setDepositing] = useState(false);
  const [addressCopied, setAddressCopied] = useState(false);
  const [sources, setSources] = useState<DirectorySource[]>([]);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const budgetUsdc = useMemo(() => atomsToUsdcText(budgetAtoms), [budgetAtoms]);
  const complete = events.find((event): event is Extract<TraceEvent, { type: "complete" }> =>
    event.type === "complete",
  );
  const answer = [...events]
    .reverse()
    .find((event): event is Extract<TraceEvent, { type: "synthesis" | "complete" }> =>
      event.type === "synthesis" || event.type === "complete",
    )?.answer;

  useEffect(() => {
    const storedKey = window.localStorage.getItem("obolus:testnet-agent-private-key");
    if (storedKey && /^0x[0-9a-fA-F]{64}$/.test(storedKey)) {
      setTestWalletPrivateKey(storedKey);
      setTestWalletAddress(privateKeyToAccount(storedKey as `0x${string}`).address);
    }

    void fetch("/api/obolus/sources")
      .then((response) => response.json())
      .then((data) => setSources(data.sources ?? []))
      .catch(() => setSources([]));
  }, []);

  const refreshTestWalletBalance = useCallback(async (address = testWalletAddress) => {
    if (!address) return;
    const response = await fetch(
      `/api/obolus/test-wallet/balance?address=${encodeURIComponent(address)}`,
    );
    const data = await response.json();
    if (response.ok) {
      setTestWalletBalance(data.balance);
    }
  }, [testWalletAddress]);

  useEffect(() => {
    if (!testWalletAddress) return;
    void refreshTestWalletBalance(testWalletAddress);
  }, [refreshTestWalletBalance, testWalletAddress]);

  function generateTestWallet() {
    const privateKey = generatePrivateKey();
    const account = privateKeyToAccount(privateKey);
    window.localStorage.setItem("obolus:testnet-agent-private-key", privateKey);
    setTestWalletPrivateKey(privateKey);
    setTestWalletAddress(account.address);
    setTestWalletBalance(null);
    setAddressCopied(false);
  }

  async function copyTestWalletAddress() {
    if (!testWalletAddress) return;
    try {
      await navigator.clipboard.writeText(testWalletAddress);
      setAddressCopied(true);
      window.setTimeout(() => setAddressCopied(false), 1500);
    } catch {
      setAddressCopied(false);
    }
  }

  async function depositTestWallet() {
    if (!testWalletPrivateKey) {
      setError("Generate a disposable testnet wallet first.");
      return;
    }

    setDepositing(true);
    setError(null);
    try {
      const response = await fetch("/api/obolus/test-wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          private_key: testWalletPrivateKey,
          amount_atoms: "10000",
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Gateway deposit failed.");
      }
      setTestWalletBalance(data.balance);
    } catch (depositError) {
      setError(depositError instanceof Error ? depositError.message : String(depositError));
    } finally {
      setDepositing(false);
    }
  }

  async function run() {
    setRunning(true);
    setError(null);
    setEvents([]);

    try {
      const response = await fetch("/api/obolus/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          budget_atoms: budgetAtoms,
          funding_mode: fundingMode,
          payer_private_key: fundingMode === "testnet_wallet" ? testWalletPrivateKey : undefined,
        }),
      });

      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Run failed with status ${response.status}.`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const line = block.split("\n").find((entry) => entry.startsWith("data: "));
          if (line) {
            const event = JSON.parse(line.slice(6)) as TraceEvent;
            setEvents((current) => [...current, event]);
            if (event.type === "error") {
              setError(event.message);
            }
          }
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : String(runError));
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className={styles.page}>
      <SiteNav active="research" ctaHref="/studio" ctaLabel="Onboard source" />
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>OBOLUS / LIVE RESEARCH</p>
          <h1>Ask once. Watch every payment.</h1>
          <form
            className={styles.terminal}
            onSubmit={(event) => {
              event.preventDefault();
              if (!running) void run();
            }}
          >
            <label>
              Question
              <textarea value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label>
              Budget atoms
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                value={budgetAtoms}
                onChange={(event) => setBudgetAtoms(event.target.value.replace(/\D/g, ""))}
              />
            </label>
            <div className={styles.formFooter}>
              <span>{budgetUsdc} USDC / max 3000 atoms</span>
              <button type="submit" disabled={running}>
                {running ? "Running" : "Run"}
              </button>
            </div>
            <div className={styles.modePanel}>
              <p className={styles.eyebrow}>FUNDING MODE</p>
              <div className={styles.segmented}>
                <button
                  type="button"
                  className={fundingMode === "sponsored" ? styles.activeSegment : ""}
                  onClick={() => setFundingMode("sponsored")}
                >
                  Sponsored
                </button>
                <button
                  type="button"
                  className={fundingMode === "testnet_wallet" ? styles.activeSegment : ""}
                  onClick={() => setFundingMode("testnet_wallet")}
                >
                  My testnet wallet
                </button>
              </div>
              {fundingMode === "sponsored" ? (
                <p>
                  Fast demo mode: Obolus pays from the capped shared Arc testnet buyer wallet.
                </p>
              ) : (
                <div className={styles.walletBox}>
                  <p>
                    Disposable Arc testnet mode. Never paste a real wallet key; this browser
                    generates a test key and sends it only to execute this testnet Gateway flow.
                  </p>
                  <div className={styles.walletActions}>
                    <button type="button" onClick={generateTestWallet}>
                      {testWalletAddress ? "Reset wallet" : "Generate wallet"}
                    </button>
                    {testWalletAddress ? (
                      <button type="button" onClick={() => void copyTestWalletAddress()}>
                        {addressCopied ? "Copied" : "Copy address"}
                      </button>
                    ) : null}
                    {testWalletAddress ? (
                      <a
                        href="https://faucet.circle.com/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Claim Arc USDC
                      </a>
                    ) : null}
                    {testWalletAddress ? (
                      <button type="button" disabled={depositing} onClick={() => void depositTestWallet()}>
                        {depositing ? "Depositing" : "Deposit 0.01"}
                      </button>
                    ) : null}
                  </div>
                  {testWalletAddress ? (
                    <div className={styles.walletAddressBlock}>
                      <span className={styles.walletAddressLabel}>
                        Wallet address — paste into the faucet to claim Arc USDC
                      </span>
                      <code className={styles.walletAddress}>{testWalletAddress}</code>
                      <span className={styles.walletMeta}>
                        Gateway {testWalletBalance?.credit_total_atoms ?? "0"} atoms credited.
                      </span>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            {error ? <p className={styles.error}>{error}</p> : null}
            {error?.includes("No sources were paid") ? (
              <p className={styles.emptyHelp}>
                This means no relevant payable source exists yet for that topic.{" "}
                <Link href="/studio">Onboard a source</Link> or try one of the corpus questions below.
              </p>
            ) : null}
          </form>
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
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <p className={styles.eyebrow}>PAYABLE CORPUS</p>
            <h2>Ask what the sources can answer.</h2>
          </div>
          <Link className={styles.textLink} href="/studio">
            Creator Studio
          </Link>
        </div>
        <div className={styles.sourceGrid}>
          {sources.map((source) => (
            <article key={source.source_id} className={styles.sourceCard}>
              <div>
                <p className={styles.sourceMeta}>
                  {source.source_kind_label} / {source.source_id} / {source.price_atoms} atoms /{" "}
                  {source.chunk_count} chunks
                </p>
                <h3>{source.title}</h3>
                <p>{source.abstract}</p>
              </div>
              <div className={styles.tagRow}>
                {source.tags.slice(0, 5).map((tag) => (
                  <span key={`${source.source_id}-${tag}`}>{tag}</span>
                ))}
              </div>
              <button type="button" onClick={() => setQuery(source.sample_question)}>
                Use sample question
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.eyebrow}>LIVE TRACE</p>
        <h2>Decision Ledger</h2>
        <div className={styles.trace}>
          {events.length === 0 ? (
            <article className={styles.traceCard}>
              <span>00</span>
              <div>
                <h3>Awaiting run</h3>
                <p>Trace events will appear here as the run executes.</p>
              </div>
            </article>
          ) : (
            events.map((event, index) => (
              <article key={`${event.type}-${index}`} className={styles.traceCard}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{eventTitle(event)}</h3>
                  <TraceBody event={event} />
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      {answer ? (
        <section className={styles.section}>
          <p className={styles.eyebrow}>ANSWER</p>
          <h2>Synthesized Result</h2>
          <p className={styles.answer}>{answer}</p>
          {complete ? (
            <Link className={styles.receiptLink} href={complete.receipt_url}>
              Open public receipt
            </Link>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
