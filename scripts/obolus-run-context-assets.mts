const baseUrl = process.env.OBOLUS_BASE_URL ?? "http://localhost:3000";
const query =
  process.env.OBOLUS_CONTEXT_ASSET_QUERY ??
  "which payment stack should an AI agent use for paid context assets and what risks must be checked";
const budgetAtoms = process.env.OBOLUS_CONTEXT_ASSET_BUDGET_ATOMS ?? "3000";

type EventRecord = Record<string, unknown> & { type?: string };

function parseSseBlock(block: string) {
  const dataLine = block.split("\n").find((line) => line.startsWith("data: "));
  if (!dataLine) return null;
  return JSON.parse(dataLine.slice(6)) as EventRecord;
}

function sourceKindOf(value: unknown) {
  if (!value || typeof value !== "object") return "asset";
  const record = value as Record<string, unknown>;
  return String(record.source_kind ?? "asset");
}

console.log(
  JSON.stringify(
    {
      demo: "mixed_context_assets",
      base_url: baseUrl,
      query,
      budget_atoms: budgetAtoms,
    },
    null,
    2,
  ),
);

const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/obolus/runs`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-forwarded-for": `10.44.12.${100 + (Date.now() % 120)}`,
  },
  body: JSON.stringify({ query, budget_atoms: budgetAtoms }),
});

if (!response.ok || !response.body) {
  const body = await response.text();
  throw new Error(`Context asset run failed: ${response.status} ${body}`);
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
    const event = parseSseBlock(block);

    if (event?.type === "start") {
      console.log(
        JSON.stringify({
          event: "start",
          query_id: event.query_id,
          budget_atoms: event.budget_atoms,
          funding_mode: event.funding_mode,
        }),
      );
    }

    if (event?.type === "discovery") {
      console.log(
        JSON.stringify({
          event: "discovery",
          candidate_count: event.candidate_count,
          source_ids: event.source_ids,
        }),
      );
    }

    if (event?.type === "pay_skip") {
      const decisions = (event.decisions as Array<Record<string, unknown>>).map((decision) => ({
        source_id: decision.source_id,
        source_kind: sourceKindOf(decision),
        decision: decision.decision,
        price_atoms: decision.price_atoms,
        reason: decision.reason,
      }));
      console.log(JSON.stringify({ event: "pay_skip", decisions }, null, 2));
    }

    if (event?.type === "acquire") {
      const payment = event.payment as Record<string, unknown>;
      console.log(
        JSON.stringify({
          event: "toll",
          source_id: payment.source_id,
          amount_atoms: payment.amount_atoms,
          recipient_wallet: payment.recipient_wallet,
          settlement_id: payment.settlement_id,
          status: payment.status,
          error: payment.error,
        }),
      );
    }

    if (event?.type === "synthesis") {
      console.log(JSON.stringify({ event: "answer", answer: event.answer }, null, 2));
    }

    if (event?.type === "attribution") {
      console.log(
        JSON.stringify({
          event: "attribution",
          claim_count: event.claim_count,
          all_quotes_verified: event.all_quotes_verified,
        }),
      );
    }

    if (event?.type === "settle") {
      const royalty = event.royalty as Record<string, unknown>;
      console.log(
        JSON.stringify({
          event: "royalty",
          source_id: royalty.source_id,
          amount_atoms: royalty.amount_atoms,
          recipient_wallet: royalty.recipient_wallet,
          settlement_id: royalty.settlement_id,
          status: royalty.status,
          error: royalty.error,
        }),
      );
    }

    if (event?.type === "complete") {
      console.log(
        JSON.stringify({
          event: "complete",
          query_id: event.query_id,
          receipt_url: `${baseUrl.replace(/\/$/, "")}${event.receipt_url}`,
          total_toll_spend_atoms: event.total_toll_spend_atoms,
          total_royalty_spend_atoms: event.total_royalty_spend_atoms,
          total_spend_atoms: event.total_spend_atoms,
        }),
      );
    }

    if (event?.type === "error") {
      console.log(JSON.stringify({ event: "error", message: event.message }));
    }

    boundary = buffer.indexOf("\n\n");
  }
}
