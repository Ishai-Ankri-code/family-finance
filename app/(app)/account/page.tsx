"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Account() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return setMsg({ ok: false, text: "לפחות 10 תווים" });
    if (pw !== pw2) return setMsg({ ok: false, text: "הסיסמאות לא תואמות" });
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "הסיסמה עודכנה" });
    if (!error) { setPw(""); setPw2(""); }
  }

  return (
    <>
      <div className="pg"><div><h1>החשבון שלי</h1><p>שינוי סיסמה</p></div></div>
      <form className="p" style={{ maxWidth: 420, gap: 14 }} onSubmit={save}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--ink-2)" }}>
          סיסמה חדשה
          <input type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="sel" style={{ padding: "10px 12px" }} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--ink-2)" }}>
          שוב, לאימות
          <input type="password" dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className="sel" style={{ padding: "10px 12px" }} />
        </label>
        <button className="btn">שמירה</button>
        {msg && <p className="foot" style={{ color: msg.ok ? "var(--pos)" : "var(--neg)" }}>{msg.text}</p>}
      </form>
    </>
  );
}
