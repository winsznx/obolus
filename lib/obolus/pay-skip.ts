import { z } from "zod";
import { discoverSources, type DiscoveryCandidate } from "./discovery.ts";
import { createServiceClient } from "./source-registry.ts";

const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-120b";

const DecisionSchema = z.object({
  source_id: z.string(),
  decision: z.enum(["pay", "skip"]),
  reason: z.string().min(12),
  estimated_value: z.number().min(0).max(100),
  max_worth_paying_atoms: z.number().int().min(0),
});

const ModelPlanSchema = z.object({
  decisions: z.array(DecisionSchema),
});

export type PaySkipDecision = {
  source_id: string;
  title: string;
  abstract: string;
  source_kind: string;
  tags: string[];
  relevance_score: number;
  price_atoms: string;
  decision: "pay" | "skip";
  reason: string;
  estimated_value: number;
  max_worth_paying_atoms: string;
};

export type BudgetSplit = {
  budget_atoms: string;
  access_cap_atoms: string;
  royalty_pool_atoms: string;
  reserve_atoms: string;
};

export type TrimLogEntry = {
  source_id: string;
  price_atoms: string;
  reason: string;
};

export type PaySkipPlan = {
  query: string;
  budget_split: BudgetSplit;
  candidates: PaySkipDecision[];
  total_planned_toll_spend_atoms: string;
  final_pay_list: string[];
  trim_log: TrimLogEntry[];
};

function budgetSplit(budgetAtoms: bigint): BudgetSplit {
  const access = (budgetAtoms * BigInt(30)) / BigInt(100);
  const royalty = (budgetAtoms * BigInt(60)) / BigInt(100);
  const reserve = budgetAtoms - access - royalty;

  return {
    budget_atoms: budgetAtoms.toString(),
    access_cap_atoms: access.toString(),
    royalty_pool_atoms: royalty.toString(),
    reserve_atoms: reserve.toString(),
  };
}

function candidatePromptView(candidate: DiscoveryCandidate) {
  return {
    source_id: candidate.source_id,
    title: candidate.title,
    abstract: candidate.abstract,
    asset_kind: candidate.source_kind,
    tags: candidate.tags,
    price_atoms: candidate.price_usdc_atoms,
    relevance_score: candidate.relevance_score,
  };
}

function responseJsonSchema(sourceIds: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["decisions"],
    properties: {
      decisions: {
        type: "array",
        minItems: sourceIds.length,
        maxItems: sourceIds.length,
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "source_id",
            "decision",
            "reason",
            "estimated_value",
            "max_worth_paying_atoms",
          ],
          properties: {
            source_id: { type: "string", enum: sourceIds },
            decision: { type: "string", enum: ["pay", "skip"] },
            reason: { type: "string" },
            estimated_value: { type: "number", minimum: 0, maximum: 100 },
            max_worth_paying_atoms: { type: "integer", minimum: 0 },
          },
        },
      },
    },
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchGroqWithRetry(body: unknown) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY in environment.");
  }

  let lastResponseText = "";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (response.ok) return response;

    lastResponseText = await response.text();
    if (response.status !== 429 || attempt === 3) {
      throw new Error(`Groq decision call failed: ${response.status} ${lastResponseText}`);
    }

    await sleep(1500 * (attempt + 1));
  }

  throw new Error(`Groq decision call failed after retries: ${lastResponseText}`);
}

async function askGroqForDecisions({
  query,
  split,
  candidates,
}: {
  query: string;
  split: BudgetSplit;
  candidates: DiscoveryCandidate[];
}) {
  const sourceIds = candidates.map((candidate) => candidate.source_id);
  const response = await fetchGroqWithRetry({
    model: GROQ_MODEL,
    temperature: 0,
    messages: [
      {
        role: "system",
        content:
          "You are Obolus' acquisition-planning agent. Decide whether each candidate context asset is worth paying to read using only the free metadata provided. Candidate assets may be articles, briefs, benchmarks, datasets, transcripts, API results, security notes, or checklists. Do not assume access to full content. Reason about marginal value, redundancy with already selected assets, price versus value, topical relevance, and the hard access cap. Return specific reasons tied to the query and the source metadata.",
      },
      {
        role: "user",
        content: JSON.stringify(
          {
            task:
              "Create a pay/skip plan. A pay decision means the source is worth spending its listed toll from the access cap before reading. A skip decision means the marginal value is too low, redundant, off-topic, or unaffordable.",
            query,
            budget_split_atoms: split,
            instructions: [
              "Use free metadata only: title, abstract, asset_kind, tags, price, relevance_score.",
              "Do not simply pay top-K or everything under budget.",
              "A pay decision requires direct answer value for the user's query, distinct marginal information, and a price justified by that marginal value.",
              "Value asset kinds by their role: benchmarks compare options, datasets supply structured facts, checklists guide implementation, security notes expose risk, transcripts and briefs explain expert context, API results provide live facts, and articles provide narrative explanation.",
              "Do not invent indirect usefulness beyond the supplied metadata. Adjacent infrastructure, identity, reputation, or payment-rail sources should be skipped unless their title or abstract directly addresses the query's main subject.",
              "Prefer sources that add distinct evidence for the query.",
              "Skip redundant sources when one selected source covers the same role more efficiently.",
              "Skip off-topic sources even if budget remains.",
              "Set max_worth_paying_atoms to the maximum toll justified by the source's marginal value for this query.",
              "If decision is pay, max_worth_paying_atoms must be greater than or equal to price_atoms. If the source is not worth its price, choose skip.",
              "If the access cap prevents buying every potentially useful source, skip lower-marginal-value or redundant sources and explicitly cite the budget tradeoff.",
              "Only cite budget pressure when the arithmetic is true: selected spend plus that source's price would exceed the access cap. If budget remains, skip for topicality, redundancy, or price-value instead.",
              "estimated_value is a 0-100 marginal-value score, not an amount.",
            ],
            candidates: candidates.map(candidatePromptView),
          },
          null,
          2,
        ),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "obolus_pay_skip_plan",
        schema: responseJsonSchema(sourceIds),
        strict: true,
      },
    },
  });

  const body = await response.json();
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("Groq decision response did not include message content.");
  }

  return ModelPlanSchema.parse(JSON.parse(content));
}

function mergeDecisions(
  candidates: DiscoveryCandidate[],
  modelPlan: z.infer<typeof ModelPlanSchema>,
): PaySkipDecision[] {
  const decisionsById = new Map(
    modelPlan.decisions.map((decision) => [decision.source_id, decision]),
  );

  return candidates.map((candidate) => {
    const decision = decisionsById.get(candidate.source_id);
    if (!decision) {
      throw new Error(`Groq decision response missing ${candidate.source_id}.`);
    }

    return {
      source_id: candidate.source_id,
      title: candidate.title,
      abstract: candidate.abstract,
      source_kind: candidate.source_kind,
      tags: candidate.tags,
      relevance_score: candidate.relevance_score,
      price_atoms: BigInt(candidate.price_usdc_atoms).toString(),
      decision: decision.decision,
      reason: decision.reason,
      estimated_value: decision.estimated_value,
      max_worth_paying_atoms: BigInt(decision.max_worth_paying_atoms).toString(),
    };
  });
}

function priority(decision: PaySkipDecision) {
  const maxWorth = BigInt(decision.max_worth_paying_atoms);
  const price = BigInt(decision.price_atoms);
  const surplus = maxWorth - price;
  const normalizedValue = Math.round(decision.estimated_value * 1000);
  const relevance = Math.round(decision.relevance_score * 1000);

  return {
    surplus,
    normalizedValue,
    relevance,
    cheaper: -Number(price),
  };
}

function compareByPriority(a: PaySkipDecision, b: PaySkipDecision) {
  const pa = priority(a);
  const pb = priority(b);
  if (pa.normalizedValue !== pb.normalizedValue) {
    return pb.normalizedValue - pa.normalizedValue;
  }
  if (pa.relevance !== pb.relevance) return pb.relevance - pa.relevance;
  if (pa.surplus !== pb.surplus) return pa.surplus > pb.surplus ? -1 : 1;
  return Number(BigInt(a.price_atoms) - BigInt(b.price_atoms));
}

function enforceAccessCap(
  decisions: PaySkipDecision[],
  accessCapAtoms: bigint,
) {
  const payDecisions = decisions
    .filter((decision) => decision.decision === "pay")
    .sort(compareByPriority);

  const keep = new Set<string>();
  const trimLog: TrimLogEntry[] = [];
  let spend = BigInt(0);

  for (const decision of payDecisions) {
    const price = BigInt(decision.price_atoms);
    const maxWorth = BigInt(decision.max_worth_paying_atoms);
    if (price > maxWorth) {
      trimLog.push({
        source_id: decision.source_id,
        price_atoms: decision.price_atoms,
        reason: `Skipped by price-value guard: price ${decision.price_atoms} atoms exceeds max_worth_paying_atoms ${decision.max_worth_paying_atoms}.`,
      });
      continue;
    }

    if (spend + price <= accessCapAtoms) {
      keep.add(decision.source_id);
      spend += price;
      continue;
    }

    trimLog.push({
      source_id: decision.source_id,
      price_atoms: decision.price_atoms,
      reason: `Trimmed by hard access cap: adding ${decision.price_atoms} atoms would exceed ${accessCapAtoms.toString()} atoms.`,
    });
  }

  const finalDecisions = decisions.map((decision) => {
    if (decision.decision !== "pay" || keep.has(decision.source_id)) {
      return decision;
    }

    return {
      ...decision,
      decision: "skip" as const,
      reason: `${decision.reason} Guarded skip: this source was not in the final priority set after enforcing max-worth and access-cap limits before any payment.`,
    };
  });

  const budgetAwareDecisions = finalDecisions.map((decision) => {
    const price = BigInt(decision.price_atoms);
    const isPotentiallyRelevant = decision.relevance_score >= 1 && decision.estimated_value >= 20;
    if (decision.decision === "pay" || !isPotentiallyRelevant || spend + price <= accessCapAtoms) {
      return decision;
    }

    return {
      ...decision,
      reason: `${decision.reason} Budget tradeoff: the final pay set already uses ${spend.toString()} of ${accessCapAtoms.toString()} access-cap atoms, so adding this ${decision.price_atoms}-atom source would require dropping a higher-priority pick.`,
    };
  });

  return { decisions: budgetAwareDecisions, spend, trimLog };
}

export async function planPaySkip({
  query,
  budget_atoms,
  topK = 5,
}: {
  query: string;
  budget_atoms: string | number | bigint;
  topK?: number;
}): Promise<PaySkipPlan> {
  const budgetAtoms = BigInt(budget_atoms);
  if (budgetAtoms <= BigInt(0)) {
    throw new Error("budget_atoms must be positive.");
  }

  const split = budgetSplit(budgetAtoms);
  const candidates = await discoverSources(query, topK);
  const modelPlan = await askGroqForDecisions({ query, split, candidates });
  const merged = mergeDecisions(candidates, modelPlan);
  const enforced = enforceAccessCap(merged, BigInt(split.access_cap_atoms));
  const finalPayList = enforced.decisions
    .filter((decision) => decision.decision === "pay")
    .sort(compareByPriority)
    .map((decision) => decision.source_id);

  return {
    query,
    budget_split: split,
    candidates: enforced.decisions,
    total_planned_toll_spend_atoms: enforced.spend.toString(),
    final_pay_list: finalPayList,
    trim_log: enforced.trimLog,
  };
}

export async function persistPaySkipPlan(queryId: string, plan: PaySkipPlan) {
  const supabase = createServiceClient();
  const rows = plan.candidates.map((candidate, index) => ({
    query_id: queryId,
    source_id: candidate.source_id,
    display_order: index + 1,
    title: candidate.title,
    abstract: candidate.abstract,
    source_kind: candidate.source_kind,
    tags: candidate.tags,
    relevance_score: candidate.relevance_score,
    price_atoms: candidate.price_atoms,
    decision: candidate.decision,
    reason: candidate.reason,
    estimated_value: candidate.estimated_value,
    max_worth_paying_atoms: candidate.max_worth_paying_atoms,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from("query_plan_decisions")
    .upsert(rows, { onConflict: "query_id,source_id" });

  if (error) {
    throw new Error(`Failed to persist pay/skip decisions: ${error.message}`);
  }
}
