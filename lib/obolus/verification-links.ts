export const ARC_TESTNET_EXPLORER_BASE_URL = "https://testnet.arcscan.app";

export type PaymentVerificationState =
  | "settled_batched"
  | "authorized_pending"
  | "failed"
  | "skipped";

export type PaymentVerification = {
  state: PaymentVerificationState;
  label: string;
  detail: string;
};

type PaymentLike = {
  recipient_wallet: string;
  settlement_id: string | null;
  status: "reserved" | "paid" | "failed" | "skipped";
};

export function explorerTransactionUrl(transactionHash: string) {
  return `${ARC_TESTNET_EXPLORER_BASE_URL}/tx/${transactionHash}`;
}

export function getBatchedPaymentVerification(
  payment: PaymentLike,
): PaymentVerification {
  if (payment.status === "paid" && payment.settlement_id) {
    return {
      state: "settled_batched",
      label: "settled (batched)",
      detail:
        "This nanopayment has a Circle settlement ID. Individual x402 nanopayments are batched into Gateway balance, so there is no per-payment Arc transaction.",
    };
  }

  if (payment.status === "reserved") {
    return {
      state: "authorized_pending",
      label: "authorized / pending",
      detail:
        "The payment is reserved or authorized, but this row does not yet have a Circle settlement ID.",
    };
  }

  if (payment.status === "failed") {
    return {
      state: "failed",
      label: "failed",
      detail: "This payment attempt failed and did not produce spendable Gateway balance.",
    };
  }

  return {
    state: "skipped",
    label: "skipped",
    detail: "This source was not paid for this run.",
  };
}

export const VERIFICATION_MECHANISM_NOTE =
  "Individual x402 nanopayments do not produce individual Arc transactions. Circle Gateway credits them into the seller's Gateway balance, then later withdrawals produce ordinary on-chain Arc transactions. Because the on-chain withdrawal fee is larger than an individual sub-cent royalty, creators accumulate royalties in Gateway and withdraw once the balance is worth settling. Obolus therefore shows the Circle settlement_id for each batched nanopayment, live Gateway balances from Circle's Gateway balance API, and real withdrawal transaction links when a creator withdraws. It does not present a bare EOA address as proof of a nanopayment.";
