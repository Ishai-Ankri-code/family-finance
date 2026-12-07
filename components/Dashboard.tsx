"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { MonthRow, Owner } from "@/lib/finance";
import { ils, monthLabel, compact } from "@/lib/format";
import CashflowChart from "./CashflowChart";

type Key = Owner | "all";
const OWNER_TABS: [Key, string][] = [["all", "כולנו"], ["ishai", "ישי"], ["noa", "נועה"], ["shared", "משותף"]];
const GROUP_COLORS: Record<string, string> = {
  "נזיל": "#2F6FED", "פיקדונות": "#7FA4F3", "השקעות וגמל": "#173B57", "פנסיה והשתלמות": "#4E6E8A", "נדל״ן": "#8A949E", "רכבים": "#C3CBD3",
};

interface Account { key: string; owner: Owner; provider: string; bank: string; kind: string; name: string; last4: string; currency: string; balance: number; ils: number; limit?: number; matures?: string }

export default function Dashboard(props: {
  rows: Record<Key, MonthRow[]>; covered: string[];
  liquid: { cash: number; credit: number; net: number };
  accounts: Account[]; goals: { category: string; monthly: number }[];
  netWorth: { net: number; byGroup: Record<string, number>; liabilities: number };
  reviewCount: number; asOf: string;
}) {
  const [owner, setOwner] = useState<Key>("all");
  // default to the latest month that looks complete (a half-uploaded month would mislead)
  const [month, setMonth] = useState(() => {
    const tot = (m: string) => { const r = props.rows.all.find((x) => x.month === m); return r ? r.expense.ishai + r.expense.noa + r.expense.shared : 0; };
    const vals = props.covered.map(tot).sort((a, b) => a - b);
    const median = vals[Math.floor(vals.length / 2)] ?? 0;
    return [...props.covered].reverse().find((m) => tot(m) >= median * 0.4) ?? props.covered[props.covered.length - 1];
  });
  const [range, setRange] = useState(6);
  const [catView, setCatView] = useState<"expense" | "income">("expense");
  const [ccy, setCcy] = useState<"orig" | "ils">("orig");

  const rows = props.rows[owner];
  const idx = rows.findIndex((r) => r.month === month);
  const cur = rows[idx];
  const prev = rows[idx - 1];
  const inc = (r?: MonthRow) => (r ? r.income.ishai + r.income.noa + r.income.shared : 0);
  const exp = (r?: MonthRow) => (r ? r.expense.ishai + r.expense.noa + r.expense.shared : 0);

  const chart = useMemo(() => {
    const out = [];
    for (let i = idx; i > idx - range && i >= 0; i--) {
      const r = rows[i];
      out.push({ month: r.month, income: inc(r), expense: exp(r), missing: !props.covered.includes(r.month) });
    }
    return out;
  }, [rows, idx, range, props.covered]);

  const cats = useMemo(() => {
    if (!cur) return [];
    const src = catView === "expense" ? cur.expenseByCat : cur.incomeByCat;
    return Object.entries(src)
      .map(([name, value]) => ({ name, value, goal: catView === "expense" ? props.goals.find((g) => g.category === name)?.monthly : undefined }))
      .sort((a, b) => b.value - a.value);
  }, [cur, catView, props.goals]);
  // goals panel always shows expenses: categories with a goal first, then the biggest others
  const goalCats = useMemo(() => {
    if (!cur) return [];
    return Object.entries(cur.expenseByCat)
      .map(([name, value]) => ({ name, value, goal: props.goals.find((g) => g.category === name)?.monthly }))
      .sort((a, b) => Number(b.goal !== undefined) - Number(a.goal !== undefined) || b.value - a.value);
  }, [cur, props.goals]);
  const catMax = Math.max(1, ...goalCats.map((c) => Math.max(c.value, c.goal ?? 0)));

  const accounts = props.accounts.filter((a) => owner === "all" || a.owner === owner);
  const checking = accounts.filter((a) => a.kind === "checking");
  const cards = accounts.filter((a) => a.kind === "card");
  const deposits = accounts.filter((a) => a.kind === "deposit");

  const groups = Object.entries(props.netWorth.byGroup).sort((a, b) => b[1] - a[1]);
  const totalAssets = groups.reduce((s, [, v]) => s + v, 0);

  return (
    <>
      <div className="pg">
        <div>
          <h1>דשבורד</h1>
          <p>יתרות עדכניות מ-Financy · <bdi className="n">{props.asOf.slice(0, 10)} {props.asOf.slice(11, 16)}</bdi></p>
        </div>
        <div className="tools">
          <div className="seg" role="group" aria-label="של מי">
            {OWNER_TABS.map(([k, l]) => (
              <button key={k} aria-pressed={owner === k} onClick={() => setOwner(k)}>{l}</button>
            ))}
          </div>
          <select className="sel" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="חודש">
            {[...props.covered].reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>
      </div>

      {props.reviewCount > 0 && (
        <div className="take warn">
          <span><b><bdi className="n">{props.reviewCount}</bdi> תנועות</b> מסומנות ככפילויות אפשריות ומחכות לאישור שלכם.</span>
          <Link href="/review">לבדיקה ←</Link>
        </div>
      )}

      <section className="kpis">
        <div className="kpi hero">
          <span>מצב נזיל</span>
          <b><bdi className="n">{ils(props.liquid.net)}</bdi></b>
          <small>עו״ש פחות אשראי פתוח · לא כולל פיקדונות והשקעות</small>
          <div className="split" aria-hidden>
            <i style={{ width: `${(props.liquid.cash / (props.liquid.cash + props.liquid.credit)) * 100}%`, background: "var(--blue)" }} />
            <i style={{ flex: 1, background: "var(--neg)" }} />
          </div>
          <div className="legend">
            <span style={{ ["--c" as string]: "var(--blue)" }}>כסף בעו״ש <bdi className="n">{ils(props.liquid.cash)}</bdi></span>
            <span style={{ ["--c" as string]: "var(--neg)" }}>אשראי <bdi className="n">{ils(props.liquid.credit)}</bdi></span>
          </div>
        </div>
        <Kpi label={`הכנסות · ${monthLabel(month)}`} value={inc(cur)} prev={inc(prev)} goodWhenUp />
        <Kpi label={`הוצאות · ${monthLabel(month)}`} value={exp(cur)} prev={exp(prev)} />
        <Kpi label={`נטו · ${monthLabel(month)}`} value={inc(cur) - exp(cur)} prev={inc(prev) - exp(prev)} goodWhenUp signed />
        <div className="kpis-foot">
          הוצאות לא כוללות העברות לחיסכון והשקעה (<bdi className="n">{ils(cur?.savings ?? 0)}</bdi> החודש) · הכנסת נועה = רווח העסק אחרי מס, ביטוח לאומי ומע״מ
        </div>
      </section>

      <div className="grid">
        <section className="p s8">
          <div className="sec-h">
            <h3>תזרים חודשי</h3>
            <div className="seg" role="group" aria-label="טווח">
              {[3, 6, 12].map((n) => <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{n} חודשים</button>)}
            </div>
          </div>
          <div className="legend">
            <span style={{ ["--c" as string]: "#1E6B45" }}>הכנסות</span>
            <span style={{ ["--c" as string]: "#B4232C" }}>הוצאות</span>
            <span style={{ color: "var(--ink-3)" }}>לחיצה על חודש בוחרת אותו</span>
          </div>
          <CashflowChart data={chart} selected={month} onSelect={(m) => props.covered.includes(m) && setMonth(m)} />
          <div className="cta-row">
            <Link className="cta" href={`/transactions?m=${month}&kind=${catView}&owner=${owner}`}>
              התנועות של {catView === "expense" ? "הוצאות" : "הכנסות"} · {monthLabel(month)} <span aria-hidden>←</span>
            </Link>
          </div>
          <div className="brk">
            <div className="sec-h">
              <div>
                <h3>פילוח לפי קטגוריה</h3>
                <p className="sub" style={{ margin: 0 }}>{monthLabel(month)}</p>
              </div>
              <div className="seg" role="group" aria-label="סוג">
                <button aria-pressed={catView === "expense"} onClick={() => setCatView("expense")}>הוצאות</button>
                <button aria-pressed={catView === "income"} onClick={() => setCatView("income")}>הכנסות</button>
              </div>
            </div>
            <Breakdown items={cats.map((c) => ({ name: c.name, value: c.value }))} />
          </div>
        </section>

        <section className="p s4">
          <div className="sec-h">
            <h3>חשבונות</h3>
            <div className="seg" role="group" aria-label="מטבע">
              <button aria-pressed={ccy === "orig"} onClick={() => setCcy("orig")}>מקורי</button>
              <button aria-pressed={ccy === "ils"} onClick={() => setCcy("ils")}>₪</button>
            </div>
          </div>
          <p className="sub">{accounts.length} חשבונות מחוברים</p>
          <div className="acc">
            <AccGroup title="עו״ש" items={checking} ccy={ccy} />
            <AccGroup title="פיקדונות" items={deposits} ccy={ccy} />
            <AccGroup title="כרטיסי אשראי · חיוב קרוב" items={cards} ccy={ccy} />
          </div>
        </section>

        <section className="p s7">
          <div className="sec-h">
            <h3>הוצאות מול יעדים · {monthLabel(month)}</h3>
          </div>
          <div className="legend"><span>פס = בפועל</span><span style={{ ["--c" as string]: "var(--navy)" }}>קו = יעד חודשי</span></div>
          <div className="rows">
            {goalCats.slice(0, 12).map((c) => {
              const over = c.goal !== undefined && c.value > c.goal;
              return (
                <div className="row" key={c.name}>
                  <div className="nm">{c.name}{c.goal !== undefined && <small>יעד <bdi className="n">{ils(c.goal)}</bdi></small>}</div>
                  <div className="track">
                    <div className={`f ${over ? "over" : ""}`} style={{ width: `${(c.value / catMax) * 100}%` }} />
                    {c.goal !== undefined && <div className="tick" style={{ right: `${(c.goal / catMax) * 100}%` }} />}
                  </div>
                  <div className="vl"><bdi className="n">{ils(c.value)}</bdi>{c.goal !== undefined && <small className={over ? "" : ""}>{Math.round((c.value / c.goal) * 100)}% מהיעד</small>}</div>
                </div>
              );
            })}
            {goalCats.length === 0 && <p className="foot">אין נתונים לחודש הזה.</p>}
          </div>
          <Link href="/cashflow" className="foot">כל הקטגוריות לאורך השנה ←</Link>
        </section>

        <section className="p s5">
          <div className="sec-h"><h3>שווי נקי</h3><Link href="/net-worth" className="foot">לפירוט ←</Link></div>
          <div className="big"><bdi className="n">{compact(props.netWorth.net)}</bdi></div>
          <p className="sub">נכסים <bdi className="n">{ils(totalAssets)}</bdi> פחות התחייבויות <bdi className="n">{ils(props.netWorth.liabilities)}</bdi></p>
          <div className="stack" aria-hidden>
            {groups.map(([g, v]) => (
              <div key={g} style={{ flex: v, background: GROUP_COLORS[g] ?? "#8A949E" }} title={g}>{v / totalAssets > 0.09 ? g : ""}</div>
            ))}
          </div>
          <div className="rows">
            {groups.map(([g, v]) => (
              <div className="row" key={g} style={{ gridTemplateColumns: "1fr auto auto" }}>
                <div className="nm"><span className="legend"><span style={{ ["--c" as string]: GROUP_COLORS[g] }}>{g}</span></span></div>
                <div className="vl" style={{ color: "var(--ink-3)" }}>{Math.round((v / totalAssets) * 100)}%</div>
                <div className="vl"><bdi className="n">{ils(v)}</bdi></div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

const PALETTE = ["#2F6FED", "#173B57", "#3E9C9A", "#D69A3A", "#8467D7", "#C2604F"];
const REST = "#8A949E";

// Donut + ranked list for one month's categories (top six, the rest grouped as "אחר").
function Breakdown({ items }: { items: { name: string; value: number }[] }) {
  const pos = items.filter((i) => i.value > 0);
  const top = pos.slice(0, 6).map((i, k) => ({ ...i, color: PALETTE[k] }));
  const restVal = pos.slice(6).reduce((s, i) => s + i.value, 0);
  const segs = restVal > 0 ? [...top, { name: "שאר הקטגוריות", value: restVal, color: REST }] : top;
  const total = segs.reduce((s, i) => s + i.value, 0);
  if (!total) return <p className="foot">אין נתונים לחודש הזה.</p>;
  const R = 70, C = 2 * Math.PI * R, gap = segs.length > 1 ? 2 : 0;
  let acc = 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 180 180" className="donut" role="img" aria-label={`סה״כ ${ils(total)}`}>
        <g transform="rotate(-90 90 90)">
          {segs.map((sg) => {
            const len = (sg.value / total) * C;
            const el = <circle key={sg.name} cx="90" cy="90" r={R} fill="none" stroke={sg.color} strokeWidth="22"
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc}><title>{`${sg.name}: ${ils(sg.value)}`}</title></circle>;
            acc += len;
            return el;
          })}
        </g>
        <text x="90" y="82" textAnchor="middle" className="d-l">סה״כ</text>
        <text x="90" y="104" textAnchor="middle" className="d-v">{ils(total)}</text>
      </svg>
      <div className="d-rows">
        {segs.map((sg) => (
          <div className="d-row" key={sg.name}>
            <span className="d-nm"><i style={{ background: sg.color }} />{sg.name}</span>
            <span className="d-tr"><b style={{ width: `${(sg.value / segs[0].value) * 100}%`, background: sg.color }} /></span>
            <span className="d-pc"><bdi className="n">{Math.round((sg.value / total) * 100)}%</bdi></span>
            <span className="d-v2"><bdi className="n">{ils(sg.value)}</bdi></span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Kpi({ label, value, prev, goodWhenUp, signed }: { label: string; value: number; prev: number; goodWhenUp?: boolean; signed?: boolean }) {
  const change = prev ? ((value - prev) / Math.abs(prev)) * 100 : null;
  const up = value >= prev;
  const good = goodWhenUp ? up : !up;
  return (
    <div className="kpi">
      <span>{label}</span>
      <b style={signed && value < 0 ? { color: "var(--neg)" } : undefined}><bdi className="n">{ils(value)}</bdi></b>
      {change !== null && isFinite(change) ? (
        <small><span className={`delta ${good ? "up" : "down"}`}>{up ? "↑" : "↓"} <bdi className="n">{Math.abs(Math.round(change))}%</bdi></span> מהחודש הקודם</small>
      ) : <small>—</small>}
    </div>
  );
}

function AccGroup({ title, items, ccy }: { title: string; items: Account[]; ccy: "orig" | "ils" }) {
  if (!items.length) return null;
  const total = items.reduce((s, a) => s + a.ils, 0);
  return (
    <>
      <div className="g"><span>{title}</span><bdi className="n">{ils(total)}</bdi></div>
      {items.map((a) => (
        <div className="a" key={a.key}>
          <div className={`logo ${a.provider}`}>{a.provider === "hapoalim" ? "פ" : "1/0"}</div>
          <div><b>{a.bank} · {a.name}</b><span>··<bdi className="n">{a.last4}</bdi>{a.matures ? ` · נפדה ${a.matures}` : ""}</span></div>
          <div className="v">
            <bdi className="n">{ccy === "ils" || a.currency === "ILS" ? ils(a.ils) : `$${a.balance.toLocaleString("en-US", { maximumFractionDigits: 0 })}`}</bdi>
            {ccy === "orig" && a.currency !== "ILS" && <small>≈ <bdi className="n">{ils(a.ils)}</bdi></small>}
            {a.limit && <small>מסגרת <bdi className="n">{ils(a.limit)}</bdi></small>}
          </div>
        </div>
      ))}
    </>
  );
}
