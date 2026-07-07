import { planPaySkip } from "../lib/obolus/pay-skip.ts";

const SCENARIOS = [
  {
    label: "A",
    query: "how do gasless USDC payments actually clear",
    budget_atoms: 3000,
  },
  {
    label: "B",
    query: "how do gasless USDC payments actually clear",
    budget_atoms: 1000,
  },
  {
    label: "C",
    query: "why should AI agents pay the publishers they cite",
    budget_atoms: 2000,
  },
] as const;

for (const scenario of SCENARIOS) {
  const plan = await planPaySkip({
    query: scenario.query,
    budget_atoms: scenario.budget_atoms,
  });

  const fullContentLeaked = plan.candidates.some((candidate) =>
    Object.prototype.hasOwnProperty.call(candidate, "full_content"),
  );

  if (fullContentLeaked) {
    throw new Error("Pay/skip plan leaked full_content.");
  }

  const spend = BigInt(plan.total_planned_toll_spend_atoms);
  const accessCap = BigInt(plan.budget_split.access_cap_atoms);
  if (spend > accessCap) {
    throw new Error("Pay/skip plan exceeded the access cap.");
  }

  console.log(JSON.stringify({ scenario: scenario.label, ...plan }, null, 2));
}
