import Link from "next/link";
import { getFinance, OWNER_LABEL, type Owner } from "@/lib/finance";
import { ils, monthLabel } from "@/lib/format";

type Kind = "expense" | "income";
type Key = Owner | "all";
const OWNER_TABS: [Key, string][] = [["all", "כולנו"], ["ishai", "ישי"], ["noa", "נועה"], ["shared", "משותף"]];

interface Line { id: string; date: string | null; category: string; description: string | null; owner: Owner; amount: number; source: string; savings?: boolean; open?: boolean; href?: string }

function shift(m: string, by: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const f = (await getFinance())!;
  const months = f.allMonths();
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : months[months.length - 1];
  const kind: Kind = sp.kind === "income" ? "income" : "expense";
  const owner: Key = (["ishai", "noa", "shared"] as string[]).includes(sp.owner ?? "") ? (sp.owner as Owner) : "all";
  const match = (o: Owner) => owner === "all" || o === owner;
  const url = (p: Partial<{ m: string; kind: Kind; owner: Key }>) => {
    const q = new URLSearchParams({ m: p.m ?? month, kind: p.kind ?? kind, owner: p.owner ?? owner });
    return `/transactions?${q}`;
  };

  let lines: Line[];
  if (kind === "expense") {
    lines = f.expenses.filter((e) => e.month === month && match(e.owner)).map((e) => ({
      id: e.id, date: e.date, category: e.category, description: e.description, owner: e.owner, amount: e.amount, source: e.source,
      savings: e.type === "savings", open: e.review_status === "open",
    }));
  } else {
    lines = f.income.filter((i) => i.month === month && match(i.owner)).map((i) => ({
      id: i.id, date: i.date, category: i.category, description: i.description, owner: i.owner, amount: i.amount, source: i.source,
    }));
    if (match("noa")) {
      const b = f.businessMonth(month);
      if (b.gross || b.opex || b.taxes) {
        lines.push({ id: `biz-${month}`, date: null, category: "רווח נטו מהעסק", owner: "noa", amount: b.net, source: "business", href: `/business?y=${month.slice(0, 4)}`,
          description: `הכנסות ${ils(b.gross)} פחות הוצאות ${ils(b.opex)} ומסים ${ils(b.taxes)}` });
      }
    }
  }

  const spend = lines.filter((l) => !l.savings);
  const saved = lines.filter((l) => l.savings);
  const group = (ls: Line[]) => {
    const g = new Map<string, Line[]>();
    for (const l of ls) { if (!g.has(l.category)) g.set(l.category, []); g.get(l.category)!.push(l); }
    return [...g.entries()]
      .map(([cat, items]) => ({ cat, items: items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.amount - a.amount), total: items.reduce((s, x) => s + x.amount, 0) }))
      .sort((a, b) => b.total - a.total);
  };
  const total = spend.reduce((s, l) => s + l.amount, 0);
  const savedTotal = saved.reduce((s, l) => s + l.amount, 0);
  const label = kind === "expense" ? "הוצאות" : "הכנסות";
  const first = months[0], last = months[months.length - 1];

  return (
    <>
      <div className="pg">
        <div>
          <h1>{label} · {monthLabel(month)}</h1>
          <p>
            <bdi className="n">{spend.length}</bdi> תנועות · סה״כ <bdi className="n">{ils(total)}</bdi>
            {kind === "expense" && savedTotal > 0 && <> · ועוד <bdi className="n">{ils(savedTotal)}</bdi> לחיסכון והשקעה</>}
          </p>
        </div>
        <div className="tools">
          <div className="seg" role="group" aria-label="של מי">
            {OWNER_TABS.map(([k, l]) => <Link key={k} className="seg-a" aria-current={owner === k} href={url({ owner: k })}>{l}</Link>)}
          </div>
          <div className="seg" role="group" aria-label="סוג">
            <Link className="seg-a" aria-current={kind === "expense"} href={url({ kind: "expense" })}>הוצאות</Link>
            <Link className="seg-a" aria-current={kind === "income"} href={url({ kind: "income" })}>הכנסות</Link>
          </div>
          <div className="seg" role="group" aria-label="חודש">
            {month > first && <Link className="seg-a" href={url({ m: shift(month, -1) })}>→ {monthLabel(shift(month, -1))}</Link>}
            {month < last && <Link className="seg-a" href={url({ m: shift(month, 1) })}>{monthLabel(shift(month, 1))} ←</Link>}
          </div>
        </div>
      </div>

      <Link href="/" className="foot">← חזרה לדשבורד</Link>

      {spend.length === 0 && <section className="p"><p className="foot">אין {label} בחודש הזה.</p></section>}
      {group(spend).map((g) => <Group key={g.cat} {...g} />)}
      {saved.length > 0 && (
        <>
          <div className="sec-h"><h2>חיסכון והשקעה · לא נספר בהוצאות</h2><small><bdi className="n">{ils(savedTotal)}</bdi></small></div>
          {group(saved).map((g) => <Group key={g.cat} {...g} />)}
        </>
      )}
    </>
  );
}

function Group({ cat, items, total }: { cat: string; items: Line[]; total: number }) {
  return (
    <section className="p tx">
      <div className="sec-h">
        <h3>{cat} <small><bdi className="n">{items.length}</bdi></small></h3>
        <b><bdi className="n">{ils(total)}</bdi></b>
      </div>
      <div className="tx-rows">
        {items.map((l) => (
          <div className="tx-row" key={l.id}>
            <span className="tx-d"><bdi className="n">{l.date ? `${l.date.slice(8, 10)}/${l.date.slice(5, 7)}` : "—"}</bdi></span>
            <span className="tx-desc">
              {l.href ? <Link href={l.href}>{l.description}</Link> : (l.description || (l.source === "base44" ? "סיכום חודשי (Base44)" : "—"))}
              {l.open && <span className="chip a">לבדיקה</span>}
            </span>
            <span className="tx-o">{OWNER_LABEL[l.owner]}</span>
            <span className="tx-v"><bdi className="n">{ils(l.amount)}</bdi></span>
          </div>
        ))}
      </div>
    </section>
  );
}
