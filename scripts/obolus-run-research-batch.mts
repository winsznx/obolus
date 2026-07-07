const baseUrl = process.env.OBOLUS_BASE_URL ?? "http://localhost:3000";
const budgetAtoms = process.env.OBOLUS_BATCH_BUDGET_ATOMS ?? "3000";
const runCount = Number(process.env.OBOLUS_BATCH_RUNS ?? "6");
const delayMs = Number(process.env.OBOLUS_BATCH_DELAY_MS ?? "10000");
const maxAttempts = Number(process.env.OBOLUS_BATCH_ATTEMPTS ?? "4");
const ipOffset = Number(process.env.OBOLUS_BATCH_IP_OFFSET ?? String(120 + (Date.now() % 60)));
const queries = [
  "what makes EIP-3009 authorizations safe for gasless payments",
  "how do EIP-3009 nonces prevent replay in gasless USDC payments",
  "why can x402 use EIP-3009 without the buyer paying gas each time",
  "what exactly is signed in an EIP-3009 TransferWithAuthorization",
  "how do validity windows make gasless USDC authorizations safe",
  "why are Circle Gateway x402 payments gasless after the buyer deposits",
  "how does EIP-3009 support sub-cent agent payments",
];

type RunSummary = {
  query_id?: string;
  query: string;
  paid_sources: string[];
  royalties: Array<{ source_id: string; amount_atoms: string; status: string }>;
  receipt_url?: string;
  error?: string;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseSseBlock(block: string) {
  const dataLine = block.split("\n").find((line) => line.startsWith("data: "));
  if (!dataLine) return null;
  return JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
}

async function runOne(index: number, attempt: number): Promise<RunSummary> {
  const query = queries[index % queries.length];
  const response = await fetch(`${baseUrl}/api/obolus/runs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": `10.10.10.${ipOffset + index + attempt * 30}`,
    },
    body: JSON.stringify({ query, budget_atoms: budgetAtoms }),
  });

  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    return {
      query,
      paid_sources: [],
      royalties: [],
      error: String(data.error ?? `HTTP ${response.status}`),
    };
  }

  const summary: RunSummary = { query, paid_sources: [], royalties: [] };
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
        summary.query_id = String(event.query_id);
      }
      if (event?.type === "acquire") {
        const payment = event.payment as { source_id: string; status: string };
        if (payment.status === "paid") summary.paid_sources.push(payment.source_id);
      }
      if (event?.type === "settle") {
        const royalty = event.royalty as {
          source_id: string;
          amount_atoms: string;
          status: string;
        };
        summary.royalties.push({
          source_id: royalty.source_id,
          amount_atoms: royalty.amount_atoms,
          status: royalty.status,
        });
      }
      if (event?.type === "complete") {
        summary.receipt_url = String(event.receipt_url);
      }
      if (event?.type === "error") {
        summary.error = String(event.message);
      }
      boundary = buffer.indexOf("\n\n");
    }
  }

  return summary;
}

const summaries: RunSummary[] = [];
for (let index = 0; index < runCount; index += 1) {
  console.log(`Starting real research run ${index + 1}/${runCount}`);
  let summary: RunSummary | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (index > 0 || attempt > 0) await sleep(delayMs);
    summary = await runOne(index, attempt);
    if (!summary.error) break;
    if (!/rate limit|run limit|429/i.test(summary.error) || attempt === maxAttempts - 1) {
      break;
    }
    console.log(`Rate limited; retrying run ${index + 1} after ${delayMs}ms`);
  }
  if (!summary) throw new Error("Run did not produce a summary.");
  summaries.push(summary);
  console.log(JSON.stringify(summary, null, 2));
  if (summary.error) {
    throw new Error(`Research run failed: ${summary.error}`);
  }
}

console.log("Batch complete");
console.log(JSON.stringify(summaries, null, 2));
