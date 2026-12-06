"use client";
import { useState, useTransition } from "react";
import { decide } from "@/app/(app)/review/actions";
import { ils, monthLabel } from "@/lib/format";

const OWNER: Record<string, string> = { ishai: "ישי", noa: "נועה", shared: "משותף" };
interface Item { id: string; owner: string; month: string; date: string | null; category: string; amount: number; description: string | null; crossUpload: boolean }

export default function Review({ items }: { items: Item[] }) {
  const [decided, setDecided] = useState<Record<string, "keep" | "remove">>({});
  const [filter, setFilter] = useState<"cross" | "all">("cross");
  const [, startTransition] = useTransition();
  const choose = (id: string, d: "keep" | "remove") => {
    setDecided((prev) => ({ ...prev, [id]: d }));
    startTransition(() => decide(id, d));
  };
  const open = items.filter((i) => !decided[i.id] && (filter === "all" || i.crossUpload));
  const removed = items.filter((i) => decided[i.id] === "remove");
  const crossCount = items.filter((i) => i.crossUpload && !decided[i.id]).length;

  return (
    <>
      <div className="pg">
        <div><h1>לבדיקה</h1><p>תנועות שנראות כמו כפילות. שום דבר לא נמחק בלי אישור שלכם.</p></div>
        <div className="seg" role="group">
          <button aria-pressed={filter === "cross"} onClick={() => setFilter("cross")}>סיכוי גבוה ({crossCount})</button>
          <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>הכל ({items.length - Object.keys(decided).length})</button>
        </div>
      </div>

      <div className="take">
        <span><b>סיכוי גבוה</b> = אותה תנועה הגיעה משני דוחות שונים שהועלו ל-Base44. <b>השאר</b> = אותו סכום ובית עסק באותו חודש באותו דוח, לרוב לגיטימי (שני קפה, תשלומים).</span>
        {removed.length > 0 && <span>הוסרו: <bdi className="n">{removed.length}</bdi> · <bdi className="n">{ils(removed.reduce((s, i) => s + i.amount, 0))}</bdi></span>}
      </div>

      <section className="p">
        <div className="scroll">
          <table className="t">
            <thead><tr><th>תיאור</th><th>חודש</th><th>תאריך</th><th>של מי</th><th>קטגוריה</th><th>סכום</th><th>סוג</th><th /></tr></thead>
            <tbody>
              {open.map((i) => (
                <tr key={i.id}>
                  <td style={{ whiteSpace: "normal", minWidth: 220 }}>{i.description ?? "—"}</td>
                  <td>{monthLabel(i.month)}</td>
                  <td className="na"><bdi className="n">{i.date ?? "—"}</bdi></td>
                  <td>{OWNER[i.owner]}</td>
                  <td>{i.category}</td>
                  <td><b><bdi className="n">{ils(i.amount, 2)}</bdi></b></td>
                  <td>{i.crossUpload ? <span className="chip r">שני דוחות</span> : <span className="chip a">אותו דוח</span>}</td>
                  <td style={{ display: "flex", gap: 6 }}>
                    <button className="btn ghost sm" onClick={() => choose(i.id, "keep")}>תקין</button>
                    <button className="btn danger sm" onClick={() => choose(i.id, "remove")}>כפילות — הסר</button>
                  </td>
                </tr>
              ))}
              {open.length === 0 && <tr><td colSpan={8} className="na" style={{ textAlign: "center", padding: 28 }}>אין תנועות פתוחות בתצוגה הזו</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="foot">בגרסת התצוגה הזו ההחלטות לא נשמרות אחרי רענון הדף. אחרי החיבור ל-Supabase הן יישמרו במסד הנתונים ויעדכנו את כל הסיכומים.</p>
      </section>
    </>
  );
}
