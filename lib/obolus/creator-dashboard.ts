import { getAddress } from "viem";
import {
  getGatewayBalanceSnapshot,
  type GatewayBalanceSnapshot,
} from "./gateway-balances.ts";
import { atomsToUsdc } from "./money.ts";
import { createServiceClient } from "./source-registry.ts";
import {
  explorerTransactionUrl,
  getBatchedPaymentVerification,
  type PaymentVerificationState,
} from "./verification-links.ts";

type SourceRow = {
  source_id: string;
  title: string;
  author_wallet: string;
};

type PaymentRow = {
  query_id: string;
  source_id: string;
  kind: "toll" | "royalty";
  created_at: string;
  updated_at: string;
  amount_atoms: string | number;
  recipient_wallet: string;
  settlement_id: string | null;
  status: "reserved" | "paid" | "failed" | "skipped";
  error_message: string | null;
};

type QueryRunRow = {
  query_id: string;
  query: string;
  created_at: string;
};

type WithdrawalRow = {
  id: string;
  created_at: string;
  creator_wallet: string;
  payout_wallet: string;
  amount_atoms: string | number;
  amount_usdc: string;
  source_chain: string;
  destination_chain: string;
  tx_hash: string | null;
  status: "submitted" | "confirmed" | "failed";
};

export type CreatorPayment = {
  query_id: string;
  source_id: string;
  source_title: string;
  kind: "toll" | "royalty";
  created_at: string;
  updated_at: string;
  amount_atoms: string;
  amount_usdc: string;
  recipient_wallet: string;
  settlement_id: string | null;
  verification_state: PaymentVerificationState;
  verification_label: string;
  verification_detail: string;
};

export type CreatorActivity = {
  query_id: string;
  query: string;
  receipt_url: string;
  latest_at: string;
  kinds_label: "toll" | "royalty" | "both";
  amount_atoms: string;
  amount_usdc: string;
  payments: CreatorPayment[];
};

export type CreatorDashboardData = {
  wallet: `0x${string}`;
  short_wallet: string;
  live_gateway_balance: GatewayBalanceSnapshot;
  total_atoms: string;
  total_usdc: string;
  toll_atoms: string;
  toll_usdc: string;
  royalty_atoms: string;
  royalty_usdc: string;
  source_count: number;
  access_count: number;
  citation_count: number;
  share_card_text: string;
  sources: Array<{
    source_id: string;
    title: string;
  }>;
  withdrawals: CreatorWithdrawal[];
  payments: CreatorPayment[];
  recent_activity: CreatorActivity[];
};

export type CreatorWithdrawal = {
  id: string;
  created_at: string;
  creator_wallet: string;
  payout_wallet: string;
  amount_atoms: string;
  amount_usdc: string;
  source_chain: string;
  destination_chain: string;
  tx_hash: string | null;
  tx_url: string | null;
  status: "submitted" | "confirmed" | "failed";
};

function amountView(value: string | number | bigint) {
  const atoms = BigInt(value);
  return {
    atoms: atoms.toString(),
    usdc: atomsToUsdc(atoms),
  };
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function normalizeWallet(wallet: string): `0x${string}` | null {
  try {
    return getAddress(wallet as `0x${string}`);
  } catch {
    return null;
  }
}

function sumAtoms(payments: Array<Pick<CreatorPayment, "amount_atoms">>) {
  return payments.reduce((sum, payment) => sum + BigInt(payment.amount_atoms), BigInt(0));
}

function latestTimestamp(payments: CreatorPayment[]) {
  return payments
    .map((payment) => payment.updated_at)
    .sort((a, b) => b.localeCompare(a))[0];
}

export async function loadCreatorDashboard(
  walletParam: string,
): Promise<CreatorDashboardData | null> {
  const wallet = normalizeWallet(walletParam);
  if (!wallet) return null;

  const supabase = createServiceClient();
  const [sourceResult, paymentResult, withdrawalResult, liveGatewayBalance] = await Promise.all([
    supabase.from("sources").select("source_id,title,author_wallet"),
    supabase
      .from("access_payments")
      .select(
        "query_id,source_id,kind,created_at,updated_at,amount_atoms,recipient_wallet,settlement_id,status,error_message",
      )
      .ilike("recipient_wallet", wallet)
      .eq("status", "paid")
      .order("updated_at", { ascending: false }),
    supabase
      .from("creator_withdrawals")
      .select(
        "id,created_at,creator_wallet,payout_wallet,amount_atoms,amount_usdc,source_chain,destination_chain,tx_hash,status",
      )
      .ilike("creator_wallet", wallet)
      .eq("status", "confirmed")
      .order("created_at", { ascending: false }),
    getGatewayBalanceSnapshot(wallet),
  ]);

  if (sourceResult.error) {
    throw new Error(`Failed to load sources for creator dashboard: ${sourceResult.error.message}`);
  }
  if (paymentResult.error) {
    throw new Error(
      `Failed to load payments for creator dashboard: ${paymentResult.error.message}`,
    );
  }
  if (withdrawalResult.error) {
    throw new Error(
      `Failed to load creator withdrawals: ${withdrawalResult.error.message}`,
    );
  }

  const sources = (sourceResult.data ?? []) as SourceRow[];
  const sourceMap = new Map(sources.map((source) => [source.source_id, source]));
  const ownedSources = sources.filter(
    (source) => source.author_wallet.toLowerCase() === wallet.toLowerCase(),
  );
  const rows = (paymentResult.data ?? []) as PaymentRow[];

  if (ownedSources.length === 0 && rows.length === 0) {
    return null;
  }

  const queryIds = [...new Set(rows.map((payment) => payment.query_id))];
  let runs: QueryRunRow[] = [];

  if (queryIds.length > 0) {
    const { data, error } = await supabase
      .from("query_runs")
      .select("query_id,query,created_at")
      .in("query_id", queryIds);

    if (error) {
      throw new Error(`Failed to load creator query activity: ${error.message}`);
    }

    runs = (data ?? []) as QueryRunRow[];
  }

  const runMap = new Map(runs.map((run) => [run.query_id, run]));
  const payments = rows.map((payment): CreatorPayment => {
    const amount = amountView(payment.amount_atoms);
    const source = sourceMap.get(payment.source_id);
    const verification = getBatchedPaymentVerification(payment);

    return {
      query_id: payment.query_id,
      source_id: payment.source_id,
      source_title: source?.title ?? payment.source_id,
      kind: payment.kind,
      created_at: payment.created_at,
      updated_at: payment.updated_at,
      amount_atoms: amount.atoms,
      amount_usdc: amount.usdc,
      recipient_wallet: payment.recipient_wallet,
      settlement_id: payment.settlement_id,
      verification_state: verification.state,
      verification_label: verification.label,
      verification_detail: verification.detail,
    };
  });

  const grouped = new Map<string, CreatorPayment[]>();
  for (const payment of payments) {
    grouped.set(payment.query_id, [...(grouped.get(payment.query_id) ?? []), payment]);
  }

  const recentActivity = [...grouped.entries()]
    .map(([queryId, group]): CreatorActivity => {
      const amount = amountView(sumAtoms(group));
      const kinds = new Set(group.map((payment) => payment.kind));
      const run = runMap.get(queryId);
      return {
        query_id: queryId,
        query: run?.query ?? queryId,
        receipt_url: `/receipt/${queryId}`,
        latest_at: latestTimestamp(group),
        kinds_label: kinds.size === 2 ? "both" : [...kinds][0],
        amount_atoms: amount.atoms,
        amount_usdc: amount.usdc,
        payments: group.sort((a, b) => {
          if (a.source_id !== b.source_id) return a.source_id.localeCompare(b.source_id);
          return a.kind.localeCompare(b.kind);
        }),
      };
    })
    .sort((a, b) => b.latest_at.localeCompare(a.latest_at));

  const tollPayments = payments.filter((payment) => payment.kind === "toll");
  const royaltyPayments = payments.filter((payment) => payment.kind === "royalty");
  const total = amountView(sumAtoms(payments));
  const toll = amountView(sumAtoms(tollPayments));
  const royalty = amountView(sumAtoms(royaltyPayments));
  const withdrawals = ((withdrawalResult.data ?? []) as WithdrawalRow[]).map(
    (withdrawal): CreatorWithdrawal => ({
      id: withdrawal.id,
      created_at: withdrawal.created_at,
      creator_wallet: withdrawal.creator_wallet,
      payout_wallet: withdrawal.payout_wallet,
      amount_atoms: BigInt(withdrawal.amount_atoms).toString(),
      amount_usdc: withdrawal.amount_usdc,
      source_chain: withdrawal.source_chain,
      destination_chain: withdrawal.destination_chain,
      tx_hash: withdrawal.tx_hash,
      tx_url: withdrawal.tx_hash ? explorerTransactionUrl(withdrawal.tx_hash) : null,
      status: withdrawal.status,
    }),
  );

  return {
    wallet,
    short_wallet: shortAddress(wallet),
    live_gateway_balance: liveGatewayBalance,
    total_atoms: total.atoms,
    total_usdc: total.usdc,
    toll_atoms: toll.atoms,
    toll_usdc: toll.usdc,
    royalty_atoms: royalty.atoms,
    royalty_usdc: royalty.usdc,
    source_count: ownedSources.length,
    access_count: tollPayments.length,
    citation_count: royaltyPayments.length,
    share_card_text: `This source earned ${total.usdc} USDC from ${royaltyPayments.length} AI citations on Obolus`,
    sources: ownedSources.map((source) => ({
      source_id: source.source_id,
      title: source.title,
    })),
    withdrawals,
    payments,
    recent_activity: recentActivity,
  };
}
