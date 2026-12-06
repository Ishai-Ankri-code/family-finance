import Cashflow from "@/components/Cashflow";
import { getFinance, type ExpenseType } from "@/lib/finance";

export default async function CashflowPage() {
  const f = (await getFinance())!;
  const counts: Record<string, Record<string, number>> = {};
  for (const e of f.expenses) {
    if (e.type === "savings") continue;
    counts[e.category] ??= {};
    counts[e.category][e.type] = (counts[e.category][e.type] ?? 0) + 1;
  }
  const typeOf: Record<string, ExpenseType> = {};
  for (const [c, m] of Object.entries(counts)) typeOf[c] = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0] as ExpenseType;
  return (
    <Cashflow
      rows={{ all: f.monthRows("all"), ishai: f.monthRows("ishai"), noa: f.monthRows("noa"), shared: f.monthRows("shared") }}
      covered={f.coveredMonths()}
      goals={f.goals.map((g) => ({ category: g.category, monthly: g.monthly_equivalent, period: g.period, amount: g.amount }))}
      typeOf={typeOf}
    />
  );
}
