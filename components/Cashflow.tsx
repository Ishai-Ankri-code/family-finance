"use client";
import { Fragment, useMemo, useState } from "react";
import type { MonthRow, Owner, ExpenseType } from "@/lib/finance";
import { ils, monthLabel } from "@/lib/format";

type Key = Owner | "all";
const OWNER_TABS: [Key, string][] = [["all", "כולנו"], ["ishai", "ישי"], ["noa", "נועה"], ["shared", "משותף"]];
const TYPE_ORDER: [ExpenseType, string][] = [
  ["fixed_essential", "קבועות חיוניות"], ["fixed_luxury", "משתנות חיוניות"], ["variable_luxury", "משתנות מותרות"],
];
const PERIOD: Record<string, string> = { monthly: "חודשי", bimonthly: "דו־חודשי", quarterly: "רבעוני", yearly: "שנתי" };

export default function Cashflow({ rows, covered, goals, typeOf }: {
  rows: Record<Key, MonthRow[]>; covered: string[];
  goals: { category: string; monthly: number; period: string; amount: number }[];
  typeOf: Record<string, ExpenseType>;
}) {
  const years = [...new Set(rows.all.map((r) => r.month.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0]);
  const [owner, setOwner] = useState<Key>("all");
  const yr = rows[owner].filter((r) => r.month.startsWith(year));
  const months = yr.map((r) => r.month);
  const activeMonths = yr.filter((r) => covered.includes(r.month)).length || 1;

  const incomeCats = useMemo(() => uniq(yr.flatMap((r) => Object.keys(r.incomeByCat))), [yr]);
  const expenseCats = useMemo(() => uniq(yr.flatMap((r) => Object.keys(r.expenseByCat))), [yr]);
  const tot = (r: MonthRow, k: "income" | "expense") => r[k].ishai + r[k].noa + r[k].shared;
  const yearIncome = yr.reduce((s, r) => s + tot(r, "income"), 0);
  const yearExpense = yr.reduce((s, r) => s + tot(r, "expense"), 0);
  const yearSavings = yr.reduce((s, r) => s + r.savings, 0);

  const catTotal = (c: string, k: "incomeByCat" | "expenseByCat") => yr.reduce((s, r) => s + (r[k][c] ?? 0), 0);

  return (
    <>
      <div className="pg">
        <div><h1>הכנסות מול הוצאות</h1><p>חודש בחודשו, לפי קטגוריה ומול היעד החודשי</p></div>
        <div className="tools">
          <div className="seg" role="group">
            {OWNER_TABS.map(([k, l]) => <button key={k} aria-pressed={owner === k} onClick={() => setOwner(k)}>{l}</button>)}
          </div>
          <div className="seg" role="group">
            {years.map((y) => <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>{y}</button>)}
          </div>
        </div>
      </div>

      <section className="kpis" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <div className="kpi"><span>הכנסות {year}</span><b><bdi className="n">{ils(yearIncome)}</bdi></b><small>ממוצע חודשי <bdi className="n">{ils(yearIncome / activeMonths)}</bdi></small></div>
        <div className="kpi"><span>הוצאות {year}</span><b><bdi className="n">{ils(yearExpense)}</bdi></b><small>ממוצע חודשי <bdi className="n">{ils(yearExpense / activeMonths)}</bdi></small></div>
        <div className="kpi"><span>נטו {year}</span><b style={{ color: yearIncome - yearExpense >= 0 ? "var(--pos)" : "var(--neg)" }}><bdi className="n">{ils(yearIncome - yearExpense)}</bdi></b><small>{yearIncome ? Math.round(((yearIncome - yearExpense) / yearIncome) * 100) : 0}% מההכנסות</small></div>
        <div className="kpi"><span>הועבר לחיסכון והשקעה</span><b><bdi className="n">{ils(yearSavings)}</bdi></b><small>כולל הפרשות פנסיה של נועה</small></div>
        {year === "2026" && <div className="kpis-foot">ספט׳–דצמ׳ 2026 יגיעו מסנכרון Financy · עד אוג׳ 2026 המקור הוא Base44</div>}
      </section>

      <section className="p">
        <h3>הכנסות</h3>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>מקור</th>{months.map((m) => <th key={m}>{monthLabel(m)}</th>)}<th>סה״כ</th><th>ממוצע</th></tr></thead>
            <tbody>
              {incomeCats.sort((a, b) => catTotal(b, "incomeByCat") - catTotal(a, "incomeByCat")).map((c) => (
                <tr key={c}>
                  <td>{c}</td>
                  {yr.map((r) => <Cell key={r.month} v={r.incomeByCat[c]} />)}
                  <td><b><bdi className="n">{ils(catTotal(c, "incomeByCat"))}</bdi></b></td>
                  <td className="na"><bdi className="n">{ils(catTotal(c, "incomeByCat") / activeMonths)}</bdi></td>
                </tr>
              ))}
              <tr className="sum"><td>סה״כ הכנסות</td>{yr.map((r) => <td key={r.month}><bdi className="n">{ils(tot(r, "income"))}</bdi></td>)}<td><bdi className="n">{ils(yearIncome)}</bdi></td><td /></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="p">
        <h3>הוצאות לפי קטגוריה</h3>
        <p className="sub">אדום = מעל היעד החודשי. העברות לחיסכון והשקעה לא נספרות כהוצאה.</p>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>קטגוריה</th><th>יעד</th>{months.map((m) => <th key={m}>{monthLabel(m)}</th>)}<th>סה״כ</th><th>ממוצע</th></tr></thead>
            <tbody>
              {TYPE_ORDER.map(([t, label]) => {
                const cats = expenseCats.filter((c) => (typeOf[c] ?? "variable_luxury") === t).sort((a, b) => catTotal(b, "expenseByCat") - catTotal(a, "expenseByCat"));
                if (!cats.length) return null;
                const groupTotal = cats.reduce((s, c) => s + catTotal(c, "expenseByCat"), 0);
                return (
                  <Fragment key={t}>
                    <tr className="grp"><td>{label}</td><td />{yr.map((r) => <td key={r.month}><bdi className="n">{ils(cats.reduce((s, c) => s + (r.expenseByCat[c] ?? 0), 0))}</bdi></td>)}<td><bdi className="n">{ils(groupTotal)}</bdi></td><td /></tr>
                    {cats.map((c) => {
                      const g = goals.find((x) => x.category === c);
                      const avg = catTotal(c, "expenseByCat") / activeMonths;
                      return (
                        <tr key={c}>
                          <td>{c}</td>
                          <td className="na">{g ? <><bdi className="n">{ils(g.amount)}</bdi>{g.period !== "monthly" ? ` ${PERIOD[g.period]}` : ""}</> : "—"}</td>
                          {yr.map((r) => <Cell key={r.month} v={r.expenseByCat[c]} over={g ? (r.expenseByCat[c] ?? 0) > g.monthly : false} />)}
                          <td><b><bdi className="n">{ils(catTotal(c, "expenseByCat"))}</bdi></b></td>
                          <td className={g && avg > g.monthly ? "over" : "na"}><bdi className="n">{ils(avg)}</bdi></td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
              <tr className="sum"><td>סה״כ הוצאות</td><td />{yr.map((r) => <td key={r.month}><bdi className="n">{ils(tot(r, "expense"))}</bdi></td>)}<td><bdi className="n">{ils(yearExpense)}</bdi></td><td /></tr>
              <tr><td>נטו</td><td />{yr.map((r) => { const n = tot(r, "income") - tot(r, "expense"); return <td key={r.month} className={n < 0 ? "neg" : "pos"}><bdi className="n">{ils(n)}</bdi></td>; })}<td><b><bdi className="n">{ils(yearIncome - yearExpense)}</bdi></b></td><td /></tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Cell({ v, over }: { v?: number; over?: boolean }) {
  if (!v) return <td className="na">–</td>;
  return <td className={over ? "over" : ""}><bdi className="n">{ils(v)}</bdi></td>;
}
const uniq = (xs: string[]) => [...new Set(xs)];
