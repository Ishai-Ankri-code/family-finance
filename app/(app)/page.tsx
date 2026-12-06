import Dashboard from "@/components/Dashboard";
import { getFinance } from "@/lib/finance";

export default async function Home() {
  const f = (await getFinance())!;
  const nw = f.netWorth();
  const accounts = f.snapshot.accounts
    .filter((a) => a.kind === "checking" || a.kind === "card" || a.kind === "deposit")
    .map((a) => ({ ...a, ils: f.toILS(a.balance, a.currency) }));
  return (
    <Dashboard
      rows={{ all: f.monthRows("all"), ishai: f.monthRows("ishai"), noa: f.monthRows("noa"), shared: f.monthRows("shared") }}
      covered={f.coveredMonths()}
      liquid={f.liquidPosition()}
      accounts={accounts}
      goals={f.goals.map((g) => ({ category: g.category, monthly: g.monthly_equivalent }))}
      netWorth={{ net: nw.net, byGroup: nw.byGroup, liabilities: nw.totalLiab }}
      reviewCount={f.reviewItems().length}
      asOf={f.snapshot.as_of}
    />
  );
}
