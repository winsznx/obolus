import { NextRequest, NextResponse } from "next/server";
import { atomsToUsdc } from "@/lib/obolus/money";
import {
  maxRunBudgetAtoms,
  runObolusPipeline,
  type RunTraceEvent,
} from "@/lib/obolus/run-pipeline";

const encoder = new TextEncoder();
const WINDOW_MS = 60 * 60 * 1000;
const runsByIp = new Map<string, number[]>();

function rateLimitMax() {
  return Number(process.env.OBOLUS_RUNS_PER_HOUR ?? "1");
}

function clientKey(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwardedFor || request.headers.get("x-real-ip") || "local";
}

function checkRateLimit(key: string) {
  const now = Date.now();
  const recent = (runsByIp.get(key) ?? []).filter((timestamp) => now - timestamp < WINDOW_MS);
  const limit = rateLimitMax();

  if (recent.length >= limit) {
    runsByIp.set(key, recent);
    return {
      allowed: false,
      retry_after_seconds: Math.ceil((WINDOW_MS - (now - recent[0])) / 1000),
      limit,
    };
  }

  recent.push(now);
  runsByIp.set(key, recent);
  return { allowed: true, retry_after_seconds: 0, limit };
}

function sse(event: RunTraceEvent | { type: "error"; message: string }) {
  return encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

function pipelineBaseUrl(request: NextRequest) {
  const configured = process.env.OBOLUS_PIPELINE_BASE_URL ?? process.env.BASE_URL;
  if (configured) return configured.replace(/\/$/, "");

  if (process.env.RAILWAY_ENVIRONMENT) {
    return `http://127.0.0.1:${process.env.PORT ?? "8080"}`;
  }

  return request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  let body: {
    query?: unknown;
    budget_atoms?: unknown;
    funding_mode?: unknown;
    payer_private_key?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";
  const budgetText = String(body.budget_atoms ?? "").trim();
  const fundingMode = body.funding_mode === "testnet_wallet" ? "testnet_wallet" : "sponsored";
  const payerPrivateKey =
    typeof body.payer_private_key === "string" ? body.payer_private_key.trim() : "";
  if (!query) {
    return NextResponse.json({ error: "Question is required." }, { status: 400 });
  }
  if (!/^\d+$/.test(budgetText)) {
    return NextResponse.json({ error: "Budget must be integer atomic USDC units." }, { status: 400 });
  }

  const budgetAtoms = BigInt(budgetText);
  const maxBudget = maxRunBudgetAtoms();
  if (budgetAtoms <= BigInt(0) || budgetAtoms > maxBudget) {
    return NextResponse.json(
      {
        error: `Budget must be between 1 and ${maxBudget.toString()} atoms (${atomsToUsdc(maxBudget)} USDC).`,
      },
      { status: 400 },
    );
  }

  if (fundingMode === "testnet_wallet" && !/^0x[0-9a-fA-F]{64}$/.test(payerPrivateKey)) {
    return NextResponse.json(
      {
        error:
          "Disposable testnet wallet mode requires a valid 0x private key generated in this browser. Never use a real-money wallet key.",
      },
      { status: 400 },
    );
  }

  if (fundingMode === "sponsored") {
    const key = clientKey(request);
    const rate = checkRateLimit(key);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Run limit reached: ${rate.limit} run per hour from this session/IP. Try again in ${rate.retry_after_seconds} seconds.`,
          retry_after_seconds: rate.retry_after_seconds,
        },
        { status: 429 },
      );
    }
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        await runObolusPipeline({
          query,
          budget_atoms: budgetAtoms,
          base_url: pipelineBaseUrl(request),
          funding_mode: fundingMode,
          payer_private_key:
            fundingMode === "testnet_wallet" ? (payerPrivateKey as `0x${string}`) : undefined,
          onEvent: async (event) => {
            controller.enqueue(sse(event));
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        controller.enqueue(sse({ type: "error", message }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
