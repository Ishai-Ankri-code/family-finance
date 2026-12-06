import Link from "next/link";
import { getFinance, ils, monthLabel, sum } from "@/lib/finance";

export default async function BusinessPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const { y } = await searchParams;
  const year = y === "2025" ? "2025" : "2026";
  const { months, rows, stats } = (await getFinance())!.businessYear(year);
  const active = rows.filter((r) => r.gross || r.opex || r.taxes);
  const n = active.length || 1;
  const T = (k: "gross" | "opex" | "operating" | "taxes" | "pensionSavings" | "net") => sum(rows.map((r) => r[k]));
  const incCats = [...new Set(rows.flatMap((r) => r.inc.map((x) => x.category)))];
  const expCats = [...new Set(rows.flatMap((r) => r.exp.map((x) => x.category)))];
  const taxCats = [...new Set(rows.flatMap((r) => r.tax.map((x) => x.category)))];
  const val = (r: (typeof rows)[number], list: "inc" | "exp" | "tax", c: string) => sum(r[list].filter((x) => x.category === c).map((x) => x.amount));
  const ys = stats.filter((s) => s.month.startsWith(year));

  const Section = ({ title, list, cats, total }: { title: string; list: "inc" | "exp" | "tax"; cats: string[]; total: (r: (typeof rows)[number]) => number }) => (
    <>
      <tr className="grp"><td>{title}</td>{rows.map((r) => <td key={r.month}><bdi className="n">{total(r) ? ils(total(r)) : "–"}</bdi></td>)}<td><bdi className="n">{ils(sum(rows.map(total)))}</bdi></td></tr>
      {cats.map((c) => (
        <tr key={list + c}>
          <td>{c}</td>
          {rows.map((r) => { const v = val(r, list, c); return <td key={r.month} className={v ? "" : "na"}>{v ? <bdi className="n">{ils(v)}</bdi> : "–"}</td>; })}
          <td><bdi className="n">{ils(sum(rows.map((r) => val(r, list, c))))}</bdi></td>
        </tr>
      ))}
    </>
  );

  return (
    <>
      <div className="pg">
        <div><h1>העסק של נועה</h1><p>טיפול ברפואה סינית ויפנית · עוסקת עצמאית</p></div>
        <div className="seg" role="group">
          {["2026", "2025"].map((v) => <Link key={v} href={`/business?y=${v}`} className="btn ghost sm" aria-current={v === year} style={v === year ? { background: "#fff", color: "var(--navy)" } : undefined}>{v}</Link>)}
        </div>
      </div>

      <section className="kpis" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <div className="kpi"><span>הכנסות ברוטו</span><b><bdi className="n">{ils(T("gross"))}</bdi></b><small>ממוצע <bdi className="n">{ils(T("gross") / n)}</bdi> לחודש</small></div>
        <div className="kpi"><span>הוצאות העסק</span><b><bdi className="n">{ils(T("opex"))}</bdi></b><small>{T("gross") ? Math.round((T("opex") / T("gross")) * 100) : 0}% מההכנסות</small></div>
        <div className="kpi"><span>מס, ביטוח לאומי ומע״מ</span><b><bdi className="n">{ils(T("taxes"))}</bdi></b><small>+ <bdi className="n">{ils(T("pensionSavings"))}</bdi> לפנסיה והשתלמות</small></div>
        <div className="kpi hero"><span>נטו לבית</span><b><bdi className="n">{ils(T("net"))}</bdi></b><small>ממוצע <bdi className="n">{ils(T("net") / n)}</bdi> לחודש</small></div>
      </section>

      <section className="p">
        <h3>נתונים חודשיים {year}</h3>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>קטגוריה</th>{months.map((m) => <th key={m}>{monthLabel(m)}</th>)}<th>סה״כ</th></tr></thead>
            <tbody>
              <Section title="הכנסות" list="inc" cats={incCats} total={(r) => r.gross} />
              <Section title="הוצאות שוטפות" list="exp" cats={expCats} total={(r) => r.opex} />
              <tr className="sum"><td>רווח תפעולי</td>{rows.map((r) => <td key={r.month}><bdi className="n">{r.operating ? ils(r.operating) : "–"}</bdi></td>)}<td><bdi className="n">{ils(T("operating"))}</bdi></td></tr>
              <Section title="מס, הפרשות וביטוחים" list="tax" cats={taxCats} total={(r) => r.taxes + r.pensionSavings} />
              <tr className="sum"><td>נטו לבית</td>{rows.map((r) => <td key={r.month} className={r.net < 0 ? "neg" : ""}><bdi className="n">{r.net ? ils(r.net) : "–"}</bdi></td>)}<td><bdi className="n">{ils(T("net"))}</bdi></td></tr>
            </tbody>
          </table>
        </div>
        <p className="foot">נטו לבית = הכנסות פחות הוצאות העסק, מס הכנסה, ביטוח לאומי ומע״מ. הפרשות לפנסיה, השתלמות וגמל נספרות כחיסכון ולא כהוצאה.</p>
      </section>

      {ys.length > 0 && (
        <section className="p">
          <h3>פעילות הקליניקה</h3>
          <div className="scroll">
            <table className="t">
              <thead><tr><th /> {ys.map((s) => <th key={s.month}>{monthLabel(s.month)}</th>)}</tr></thead>
              <tbody>
                <tr><td>טיפולים</td>{ys.map((s) => <td key={s.month}><bdi className="n">{s.treatments}</bdi></td>)}</tr>
                <tr><td>מטופלים חדשים</td>{ys.map((s) => <td key={s.month}><bdi className="n">{s.new_patients}</bdi></td>)}</tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
