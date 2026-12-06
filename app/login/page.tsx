"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Login() {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    const sb = supabaseBrowser();
    const addr = email.trim().toLowerCase();
    if (mode === "password") {
      const { error } = await sb.auth.signInWithPassword({ email: addr, password });
      if (error) { setErr(error.message === "Invalid login credentials" ? "מייל או סיסמה שגויים" : error.message); setState("error"); return; }
      window.location.href = "/";
      return;
    }
    const { error } = await sb.auth.signInWithOtp({ email: addr, options: { emailRedirectTo: `${window.location.origin}/auth/callback`, shouldCreateUser: false } });
    if (error) { setErr(error.message.includes("rate limit") ? "נשלחו יותר מדי קישורים. נסו שוב בעוד כשעה, או היכנסו עם סיסמה." : error.message); setState("error"); }
    else setState("sent");
  }

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <form className="p" style={{ width: "min(420px, 100%)", gap: 16 }} onSubmit={submit}>
        <div className="mark"><i>א</i><div><b>הכספים שלנו</b><span>ישי ונועה אנקרי</span></div></div>
        <div className="seg" role="group">
          <button type="button" aria-pressed={mode === "password"} onClick={() => setMode("password")}>סיסמה</button>
          <button type="button" aria-pressed={mode === "link"} onClick={() => setMode("link")}>קישור במייל</button>
        </div>
        {state === "sent" ? (
          <div className="take"><span>שלחנו קישור כניסה ל-<b><bdi>{email}</bdi></b>. פותחים את המייל ולוחצים על הקישור.</span></div>
        ) : (
          <>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--ink-2)" }}>
              מייל
              <input type="email" required dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="sel" style={{ padding: "10px 12px", fontSize: 15 }} />
            </label>
            {mode === "password" && (
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--ink-2)" }}>
                סיסמה
                <input type="password" required dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="sel" style={{ padding: "10px 12px", fontSize: 15 }} />
              </label>
            )}
            <button className="btn" disabled={state === "busy"}>{state === "busy" ? "רגע…" : mode === "password" ? "כניסה" : "שלחו לי קישור כניסה"}</button>
            {state === "error" && <p className="foot" style={{ color: "var(--neg)" }}>{err}</p>}
            <p className="foot">הגישה פתוחה רק לישי ולנועה.</p>
          </>
        )}
      </form>
    </div>
  );
}
