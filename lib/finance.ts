// Data layer: loads the household's data from Supabase (RLS limits it to Ishai and Noa)
// and computes everything the screens need.
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
export { monthLabel, ils, compact } from "@/lib/format";

export type Owner = "ishai" | "noa" | "shared";
export const OWNERS: Owner[] = ["ishai", "noa", "shared"];
export const OWNER_LABEL: Record<Owner, string> = { ishai: "ישי", noa: "נועה", shared: "משותף" };

export type ExpenseType = "fixed_essential" | "fixed_luxury" | "variable_luxury" | "savings";
export const TYPE_LABEL: Record<ExpenseType, string> = {
  fixed_essential: "קבועות חיוניות",
  fixed_luxury: "משתנות חיוניות",
  variable_luxury: "משתנות מותרות",
  savings: "חיסכון והשקעה",
};

export interface Expense {
  id: string; owner: Owner; month: string; date: string | null; category: string;
  type: ExpenseType; amount: number; description: string | null; source: string; flags: string[]; review_status: string | null;
}
export interface Income { id: string; owner: Owner; month: string; date: string | null; category: string; amount: number; is_transfer: boolean; description: string | null; source: string }
export interface MonthRow {
  month: string;
  income: Record<Owner, number>;
  expense: Record<Owner, number>;
  savings: number;
  incomeByCat: Record<string, number>;
  expenseByCat: Record<string, number>;
  expenseByType: Record<ExpenseType, number>;
}
export interface Holding { group: string; name: string; owner: Owner; institution: string; value: number; asOf: string; live: boolean }
export interface LiveAccount { key: string; owner: Owner; provider: string; bank: string; kind: string; name: string; last4: string; currency: string; balance: number; limit?: number; matures?: string }

export const GROUP_ORDER = ["נזיל", "פיקדונות", "השקעות וגמל", "פנסיה והשתלמות", "נדל״ן", "רכבים"];
const TAXES = new Set(["מס הכנסה", "ביטוח לאומי", 'מע"מ']);
const BUSINESS_SAVINGS = new Set(["פנסיה", "קרן השתלמות", "גמל להשקעה"]);
const REPLACED_BY_LIVE = new Set(["עו״ש וואן זירו", "עו״ש מט״ח וואן זירו", "תיק ניירות ערך"]);
const GROUP_OF: Record<string, string> = { pension: "פנסיה והשתלמות", savings: "השקעות וגמל", investment: "השקעות וגמל", emergency: "נזיל", deposit: "פיקדונות" };
const DEFAULT_CONNECTIONS = [
  { provider: "hapoalim", status: "ACTIVE", fresh: null },
  { provider: "one-zero", status: "ACTIVE", fresh: null },
  { provider: "mizrahi", status: "EXPIRED", fresh: null },
];

export function sum(xs: number[]) { return xs.reduce((a, b) => a + b, 0); }
const num = (v: unknown) => Number(v ?? 0);
const zero = (): Record<Owner, number> => ({ ishai: 0, noa: 0, shared: 0 });

async function all<T>(q: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

// PostgREST caps every response at 1000 rows, so page through large tables.
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const size = 1000, out: T[] = [];
  for (let from = 0; ; from += size) {
    const rows = await all(page(from, from + size - 1));
    out.push(...rows);
    if (rows.length < size) return out;
  }
}

// One load per request, shared by layout and page.
export const getFinance = cache(async () => {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const me = await all<{ email: string; person: string }>(sb.from("allowed_users").select("email, person"));
  const mine = me.find((m) => m.email === auth.user!.email?.toLowerCase());
  if (!mine) return null;

  const [tx, be, bs, hold, ass, gl, live, runs] = await Promise.all([
    allPages<Record<string, unknown>>((a, b) => sb.from("transactions").select("*").or("review_status.is.null,review_status.neq.remove").order("id").range(a, b)),
    allPages<Record<string, unknown>>((a, b) => sb.from("business_entries").select("*").order("id").range(a, b)),
    all<Record<string, unknown>>(sb.from("business_stats").select("*")),
    all<Record<string, unknown>>(sb.from("holdings").select("*")),
    all<Record<string, unknown>>(sb.from("assets").select("*")),
    all<Record<string, unknown>>(sb.from("goals").select("*")),
    all<Record<string, unknown>>(sb.from("live_accounts").select("*")),
    all<Record<string, unknown>>(sb.from("sync_runs").select("*").eq("status", "ok").order("finished_at", { ascending: false }).limit(1)),
  ]);
  return build(mine.person as Owner, tx, be, bs, hold, ass, gl, live, runs[0]);
});

function build(
  person: Owner,
  tx: Record<string, unknown>[], be: Record<string, unknown>[], bs: Record<string, unknown>[],
  hold: Record<string, unknown>[], ass: Record<string, unknown>[], gl: Record<string, unknown>[],
  liveRows: Record<string, unknown>[], lastRun?: Record<string, unknown>,
) {
  const expenses: Expense[] = tx.filter((t) => t.kind === "expense").map((t) => ({
    id: t.id as string, owner: t.owner as Owner, month: t.month as string, date: (t.date as string) ?? null,
    category: t.category as string, type: (t.type as ExpenseType) ?? "variable_luxury", amount: num(t.amount),
    description: (t.description as string) ?? null, source: t.source as string, flags: (t.flags as string[]) ?? [],
    review_status: (t.review_status as string) ?? null,
  }));
  const income: Income[] = tx.filter((t) => t.kind === "income" && !t.is_transfer).map((t) => ({
    id: t.id as string, owner: t.owner as Owner, month: t.month as string, date: (t.date as string) ?? null, category: t.category as string, amount: num(t.amount), is_transfer: false,
    description: (t.description as string) ?? null, source: t.source as string,
  }));
  const business = be.filter((b) => b.kind !== "tax").map((b) => ({ month: b.month as string, kind: b.kind as "income" | "expense", category: b.category as string, amount: num(b.amount) }));
  const businessTax = be.filter((b) => b.kind === "tax").map((b) => ({ month: b.month as string, category: b.category as string, amount: num(b.amount) }));
  const businessStats = bs.map((s) => ({ month: s.month as string, treatments: num(s.treatments), new_patients: num(s.new_patients) })).sort((a, b) => a.month.localeCompare(b.month));
  const goals = gl.map((g) => ({ category: g.category as string, amount: num(g.amount), period: g.period as string, monthly_equivalent: num(g.monthly_equivalent) }));
  const accounts: LiveAccount[] = liveRows.map((a) => ({
    key: a.key as string, owner: a.owner as Owner, provider: a.provider as string, bank: a.bank as string, kind: a.kind as string,
    name: a.name as string, last4: (a.last4 as string) ?? "", currency: a.currency as string, balance: num(a.balance),
    limit: a.credit_limit != null ? num(a.credit_limit) : undefined, matures: (a.matures as string) ?? undefined,
  }));
  const updatedAt = liveRows.map((a) => a.updated_at as string).sort().pop() ?? new Date().toISOString();
  const detail = (lastRun?.detail ?? {}) as { connections?: { provider: string; status: string; fresh: string | null }[]; fx?: Record<string, number> };
  const snapshot = {
    as_of: new Date(updatedAt).toLocaleString("sv-SE", { timeZone: "Asia/Jerusalem" }).replace(" ", "T"),
    fx: detail.fx ?? { USD: 3.291 },
    connections: detail.connections ?? DEFAULT_CONNECTIONS,
    accounts,
  };
  const toILS = (amount: number, currency: string) => (currency === "ILS" ? amount : amount * (snapshot.fx[currency] ?? 1));

  function businessMonth(month: string) {
    const inc = business.filter((b) => b.month === month && b.kind === "income");
    const exp = business.filter((b) => b.month === month && b.kind === "expense");
    const tax = businessTax.filter((t) => t.month === month);
    const gross = sum(inc.map((x) => x.amount));
    const opex = sum(exp.map((x) => x.amount));
    const taxes = sum(tax.filter((t) => TAXES.has(t.category)).map((t) => t.amount));
    const pensionSavings = sum(tax.filter((t) => BUSINESS_SAVINGS.has(t.category)).map((t) => t.amount));
    return { gross, opex, operating: gross - opex, taxes, pensionSavings, net: gross - opex - taxes, inc, exp, tax };
  }

  function allMonths(): string[] {
    const s = new Set<string>();
    expenses.forEach((e) => s.add(e.month));
    income.forEach((i) => s.add(i.month));
    business.forEach((b) => s.add(b.month));
    return [...s].filter((m) => m >= "2025-01").sort();
  }

  function monthRows(owner: Owner | "all" = "all"): MonthRow[] {
    const match = (o: Owner) => owner === "all" || owner === o;
    return allMonths().map((month) => {
      const row: MonthRow = {
        month, income: zero(), expense: zero(), savings: 0, incomeByCat: {}, expenseByCat: {},
        expenseByType: { fixed_essential: 0, fixed_luxury: 0, variable_luxury: 0, savings: 0 },
      };
      for (const i of income) {
        if (i.month !== month || !match(i.owner)) continue;
        row.income[i.owner] += i.amount;
        const k = `${OWNER_LABEL[i.owner]} · ${i.category}`;
        row.incomeByCat[k] = (row.incomeByCat[k] ?? 0) + i.amount;
      }
      if (match("noa")) {
        const b = businessMonth(month);
        if (b.gross || b.opex || b.taxes) {
          row.income.noa += b.net;
          row.incomeByCat["נועה · רווח נטו מהעסק"] = b.net;
          row.savings += b.pensionSavings;
        }
      }
      for (const e of expenses) {
        if (e.month !== month || !match(e.owner)) continue;
        row.expenseByType[e.type] += e.amount;
        if (e.type === "savings") { row.savings += e.amount; continue; }
        row.expense[e.owner] += e.amount;
        row.expenseByCat[e.category] = (row.expenseByCat[e.category] ?? 0) + e.amount;
      }
      return row;
    });
  }

  function coveredMonths() {
    // months with meaningful expense data (base44 aggregates or synced transactions)
    const totals: Record<string, number> = {};
    expenses.forEach((e) => (totals[e.month] = (totals[e.month] ?? 0) + e.amount));
    return Object.entries(totals).filter(([, t]) => t >= 2000).map(([m]) => m).sort();
  }

  function holdings(): { assets: Holding[]; liabilities: Holding[] } {
    const asOf = snapshot.as_of.slice(0, 10);
    const out: Holding[] = [];
    for (const a of accounts) {
      const value = toILS(a.balance, a.currency);
      if (a.kind === "checking") out.push({ group: "נזיל", name: a.name, owner: a.owner, institution: a.bank, value, asOf, live: true });
      if (a.kind === "deposit") out.push({ group: "פיקדונות", name: a.name, owner: a.owner, institution: a.bank, value, asOf, live: true });
      if (a.kind === "securities") out.push({ group: "השקעות וגמל", name: a.name, owner: a.owner, institution: a.bank, value, asOf, live: true });
    }
    const latest = new Map<string, Record<string, unknown>>();
    for (const b of [...hold].sort((x, y) => String(x.as_of).localeCompare(String(y.as_of)))) latest.set(`${b.owner}|${b.account}`, b);
    for (const b of latest.values()) {
      const account = b.account as string, type = b.type as string;
      if (b.owner === "ishai" && REPLACED_BY_LIVE.has(account)) continue;
      let group = GROUP_OF[type] ?? "השקעות וגמל";
      if (account.includes("פקדון") || account.includes("פיקדון")) group = "פיקדונות";
      if (account.includes("השתלמות") && type !== "pension") group = "פנסיה והשתלמות";
      out.push({ group, name: account, owner: b.owner as Owner, institution: (b.institution as string) ?? "", value: num(b.amount), asOf: b.as_of as string, live: false });
    }
    for (const a of ass) {
      out.push({ group: a.kind === "real_estate" ? "נדל״ן" : "רכבים", name: a.name as string, owner: a.owner as Owner, institution: "הערכה", value: num(a.value), asOf: (a.as_of as string) ?? "", live: false });
    }
    const liabilities: Holding[] = accounts
      .filter((a) => a.kind === "loan" || a.kind === "card")
      .map((a) => ({ group: a.kind === "loan" ? "משכנתא" : "אשראי", name: `${a.name} ··${a.last4}`, owner: a.owner, institution: a.bank, value: -a.balance, asOf, live: true }));
    return { assets: out, liabilities };
  }

  function netWorth() {
    const { assets, liabilities } = holdings();
    const byGroup: Record<string, number> = {};
    assets.forEach((a) => (byGroup[a.group] = (byGroup[a.group] ?? 0) + a.value));
    const totalAssets = sum(assets.map((a) => a.value));
    const totalLiab = sum(liabilities.map((l) => l.value));
    return { assets, liabilities, byGroup, totalAssets, totalLiab, net: totalAssets - totalLiab };
  }

  function liquidPosition() {
    const cash = sum(accounts.filter((a) => a.kind === "checking").map((a) => toILS(a.balance, a.currency)));
    const credit = -sum(accounts.filter((a) => a.kind === "card").map((a) => a.balance));
    return { cash, credit, net: cash - credit };
  }

  function reviewItems() {
    return expenses
      .filter((e) => e.review_status === "open")
      .map((e) => ({ ...e, crossUpload: e.flags.includes("possible_duplicate_cross_upload") }))
      .sort((a, b) => (a.crossUpload === b.crossUpload ? b.month.localeCompare(a.month) : a.crossUpload ? -1 : 1));
  }

  function businessYear(year: string) {
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
    return { months, rows: months.map((m) => ({ month: m, ...businessMonth(m) })), stats: businessStats };
  }

  return {
    person, snapshot, toILS, expenses, income, goals,
    businessMonth, allMonths, monthRows, coveredMonths, holdings, netWorth, liquidPosition, reviewItems, businessYear,
  };
}

export type Finance = NonNullable<Awaited<ReturnType<typeof getFinance>>>;
