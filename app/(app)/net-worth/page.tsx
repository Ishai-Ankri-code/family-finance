import { getFinance, GROUP_ORDER, OWNER_LABEL, ils, compact, type Holding } from "@/lib/finance";

const COLORS: Record<string, string> = {
  "נזיל": "#2F6FED", "פיקדונות": "#7FA4F3", "השקעות וגמל": "#173B57", "פנסיה והשתלמות": "#4E6E8A", "נדל״ן": "#8A949E", "רכבים": "#C3CBD3",
};

function staleness(asOf: string) {
  const d = new Date(asOf.length === 7 ? asOf + "-01" : asOf);
  const months = Math.round((Date.now() - d.getTime()) / (30.4 * 864e5));
  if (months <= 1) return null;
  return months;
}

export default async function NetWorthPage() {
  const nw = (await getFinance())!.netWorth();
  const pension = nw.byGroup["פנסיה והשתלמות"] ?? 0;
  const liquid = (nw.byGroup["נזיל"] ?? 0) + (nw.byGroup["פיקדונות"] ?? 0);
  const realEstate = nw.byGroup["נדל״ן"] ?? 0;
  const mortgage = nw.liabilities.filter((l) => l.group === "משכנתא").reduce((s, l) => s + l.value, 0);
  const stale = nw.assets.filter((a) => !a.live && staleness(a.asOf));

  return (
    <>
      <div className="pg">
        <div><h1>הון ונכסים</h1><p>כל מה שיש לנו, פחות מה שאנחנו חייבים</p></div>
      </div>

      <div className="grid">
        <section className="p s5">
          <span className="sub" style={{ margin: 0 }}>שווי נקי</span>
          <div className="big"><bdi className="n">{ils(nw.net)}</bdi></div>
          <p className="foot">מתוכו פנסיוני ו־השתלמות <bdi className="n">{ils(pension)}</bdi> — כסף שלא נגיש היום</p>
          <div className="kv">
            <div><b><bdi className="n">{compact(liquid)}</bdi></b><span>נזיל ופיקדונות</span></div>
            <div><b><bdi className="n">{compact(realEstate - mortgage)}</bdi></b><span>הון עצמי בנדל״ן</span></div>
            <div><b><bdi className="n">{compact(nw.net - pension)}</bdi></b><span>שווי נקי בלי פנסיה</span></div>
          </div>
        </section>
        <section className="p s7">
          <h3>הרכב הנכסים</h3>
          <p className="sub">סה״כ נכסים <bdi className="n">{ils(nw.totalAssets)}</bdi> · התחייבויות <bdi className="n">{ils(nw.totalLiab)}</bdi></p>
          <div className="stack" style={{ height: 56 }}>
            {GROUP_ORDER.filter((g) => nw.byGroup[g]).map((g) => (
              <div key={g} style={{ flex: nw.byGroup[g], background: COLORS[g] }} title={g}>
                {nw.byGroup[g] / nw.totalAssets > 0.08 ? g : ""}
              </div>
            ))}
          </div>
          <div className="stats">
            {GROUP_ORDER.filter((g) => nw.byGroup[g]).map((g) => (
              <div className="stat" key={g} style={{ borderColor: COLORS[g] }}>
                <b><bdi className="n">{compact(nw.byGroup[g])}</bdi></b><span>{g} · {Math.round((nw.byGroup[g] / nw.totalAssets) * 100)}%</span>
              </div>
            ))}
            <div className="stat neg"><b><bdi className="n">-{compact(nw.totalLiab)}</bdi></b><span>משכנתא ואשראי</span></div>
          </div>
        </section>
      </div>

      {stale.length > 0 && (
        <div className="take warn">
          <span><b><bdi className="n">{stale.length}</bdi> נכסים</b> מעודכנים ידנית ולא עודכנו יותר מחודש (פנסיה, גמל, קריפטו וחשבונות שלא מחוברים ל-Financy). כדאי לעדכן פעם ברבעון.</span>
        </div>
      )}

      <section className="p">
        <h3>פירוט נכסים</h3>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>נכס</th><th>בעלים</th><th>גוף</th><th>מקור</th><th>נכון ל־</th><th>שווי</th></tr></thead>
            <tbody>
              {GROUP_ORDER.filter((g) => nw.byGroup[g]).map((g) => (
                <Group key={g} title={g} rows={nw.assets.filter((a) => a.group === g).sort((a, b) => b.value - a.value)} total={nw.byGroup[g]} />
              ))}
              <tr className="grp"><td>התחייבויות</td><td /><td /><td /><td /><td><bdi className="n">-{ils(nw.totalLiab)}</bdi></td></tr>
              {nw.liabilities.map((l) => (
                <tr key={l.name}>
                  <td>{l.name}</td><td>{OWNER_LABEL[l.owner]}</td><td>{l.institution}</td>
                  <td><span className="chip g">Financy</span></td><td><bdi className="n">{l.asOf}</bdi></td>
                  <td className="neg"><bdi className="n">-{ils(l.value)}</bdi></td>
                </tr>
              ))}
              <tr className="sum"><td>שווי נקי</td><td /><td /><td /><td /><td><bdi className="n">{ils(nw.net)}</bdi></td></tr>
            </tbody>
          </table>
        </div>
        <p className="foot">יתרות Financy מתעדכנות אוטומטית. פנסיה, השתלמות, גמל, קריפטו, נדל״ן ורכב מתעדכנים ידנית (Open Banking לא מכסה אותם).</p>
      </section>
    </>
  );
}

function Group({ title, rows, total }: { title: string; rows: Holding[]; total: number }) {
  return (
    <>
      <tr className="grp"><td>{title}</td><td /><td /><td /><td /><td><bdi className="n">{ils(total)}</bdi></td></tr>
      {rows.map((r) => {
        const s = !r.live ? staleness(r.asOf) : null;
        return (
          <tr key={r.group + r.name + r.owner}>
            <td>{r.name}</td><td>{OWNER_LABEL[r.owner]}</td><td>{r.institution}</td>
            <td>{r.live ? <span className="chip g">Financy</span> : <span className="chip b">ידני</span>}</td>
            <td className={s && s > 3 ? "over" : ""}><bdi className="n">{r.asOf}</bdi>{s && s > 3 ? ` · לפני ${s} ח׳` : ""}</td>
            <td><bdi className="n">{ils(r.value)}</bdi></td>
          </tr>
        );
      })}
    </>
  );
}
