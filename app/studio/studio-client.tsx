"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SiteNav } from "@/components/obolus/site-nav";
import {
  CONTEXT_ASSET_KINDS,
  contextAssetKindLabel,
  type ContextAssetKind,
} from "@/lib/obolus/context-assets";
import styles from "./studio.module.css";

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    };
  }
}

type IngestedSource = {
  source_id: string;
  title: string;
  abstract: string;
  source_kind: string;
  source_url: string;
  price_atoms: string;
  chunk_count: number;
  full_content_chars: number;
};

function shortAddress(address: string) {
  if (!address.startsWith("0x") || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function normalizeUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function creatorSubmissionMessage({
  wallet,
  displayName,
  sourceUrl,
  priceAtoms,
  nonce,
}: {
  wallet: string;
  displayName: string;
  sourceUrl: string;
  priceAtoms: string;
  nonce: string;
}) {
  return [
    "Obolus creator source submission",
    `Wallet: ${wallet}`,
    `Display name: ${displayName.trim()}`,
    `Source URL: ${sourceUrl.trim()}`,
    `Price atoms: ${priceAtoms}`,
    `Nonce: ${nonce}`,
    "I confirm I own or am authorized to monetize this source on Obolus testnet.",
  ].join("\n");
}

export default function StudioClient() {
  const [wallet, setWallet] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [socialHandle, setSocialHandle] = useState("");
  const [bio, setBio] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceKind, setSourceKind] = useState<ContextAssetKind>("article");
  const [title, setTitle] = useState("");
  const [priceAtoms, setPriceAtoms] = useState("500");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<IngestedSource | null>(null);

  const canSubmit = useMemo(
    () => wallet && displayName.trim() && sourceUrl.trim() && /^\d+$/.test(priceAtoms),
    [displayName, priceAtoms, sourceUrl, wallet],
  );

  async function connectWallet() {
    setError(null);
    if (!window.ethereum) {
      setError("No browser wallet found. Install a wallet that supports personal_sign.");
      return;
    }

    const accounts = (await window.ethereum.request({
      method: "eth_requestAccounts",
    })) as string[];
    setWallet(accounts[0] ?? "");
  }

  async function submitSource() {
    if (!window.ethereum) {
      setError("No browser wallet found.");
      return;
    }
    if (!canSubmit) {
      setError("Connect a wallet and fill the required source fields.");
      return;
    }

    setPending(true);
    setError(null);
    setSource(null);

    try {
      const nonce = crypto.randomUUID();
      const normalizedSourceUrl = normalizeUrl(sourceUrl);
      const normalizedWebsiteUrl = normalizeUrl(websiteUrl);
      const message = creatorSubmissionMessage({
        wallet,
        displayName,
        sourceUrl: normalizedSourceUrl,
        priceAtoms,
        nonce,
      });
      const signature = (await window.ethereum.request({
        method: "personal_sign",
        params: [message, wallet],
      })) as string;

      const response = await fetch("/api/obolus/creator/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet,
          display_name: displayName,
          website_url: normalizedWebsiteUrl,
          social_handle: socialHandle,
          bio,
          source_url: normalizedSourceUrl,
          source_kind: sourceKind,
          price_atoms: priceAtoms,
          title,
          nonce,
          signature,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Source onboarding failed.");
      }

      setSource(data.source as IngestedSource);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className={styles.page}>
      <SiteNav active="studio" />
      <section className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>CREATOR STUDIO / ARC TESTNET</p>
          <h1>Turn real expertise into a payable context asset.</h1>
          <p className={styles.lede}>
            Connect a payout wallet, sign ownership intent, and Obolus will fetch, abstract,
            chunk, embed, and price your creator-owned context asset behind x402.
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={() => void connectWallet()}>
              {wallet ? shortAddress(wallet) : "Connect Wallet"}
            </button>
            {wallet ? <Link href={`/creator/${wallet}`}>Creator Dashboard</Link> : null}
          </div>
        </div>
        <div className={styles.proofBox}>
          <p className={styles.eyebrow}>WHAT CREATORS GET</p>
          <ul>
            <li>Paid access toll when a research agent buys your asset.</li>
            <li>Weighted royalty when your quotes ground the final answer.</li>
            <li>Public dashboard with receipts, balances, and share card.</li>
          </ul>
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.eyebrow}>SOURCE SUBMISSION</p>
        <div className={styles.formGrid}>
          <label>
            Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
          </label>
          <label>
            Price atoms
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              value={priceAtoms}
              onChange={(event) => setPriceAtoms(event.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label>
            Website
            <input value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} />
          </label>
          <label>
            Social handle
            <input value={socialHandle} onChange={(event) => setSocialHandle(event.target.value)} />
          </label>
          <label className={styles.wide}>
            Source URL
            <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} />
          </label>
          <label>
            Asset kind
            <select
              value={sourceKind}
              onChange={(event) => setSourceKind(event.target.value as ContextAssetKind)}
            >
              {CONTEXT_ASSET_KINDS.filter((kind) => kind !== "dev").map((kind) => (
                <option key={kind} value={kind}>
                  {contextAssetKindLabel(kind)}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.wide}>
            Optional title
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className={styles.wide}>
            Bio
            <textarea value={bio} onChange={(event) => setBio(event.target.value)} />
          </label>
        </div>
        <div className={styles.footer}>
          <p>
            The signed message is a testnet consent record. It does not prove ownership by itself;
            cohort curation still matters.
          </p>
          <button type="button" disabled={!canSubmit || pending} onClick={() => void submitSource()}>
            {pending ? "Ingesting" : "Sign + Ingest"}
          </button>
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
        {source ? (
          <article className={styles.result}>
            <p className={styles.eyebrow}>SOURCE LIVE</p>
            <h2>{source.title}</h2>
            <p>{source.abstract}</p>
            <div className={styles.metrics}>
              <span>{source.source_id}</span>
              <span>{contextAssetKindLabel(source.source_kind)}</span>
              <span>{source.price_atoms} atoms</span>
              <span>{source.chunk_count} chunks</span>
              <span>{source.full_content_chars} chars</span>
            </div>
            <Link href="/">Ask against this asset</Link>
          </article>
        ) : null}
      </section>
    </main>
  );
}
