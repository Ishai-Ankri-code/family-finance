"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) { setErr(error.message); setState("error"); } else setState("sent");
  }

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <form className="p" style={{ width: "min(420px, 100%)", gap: 16 }} onSubmit={send}>
        <div className="mark"><i>א</i><div><b>הכספים שלנו</b><span>ישי ונועה אנקרי</span></div></div>
        {state === "sent" ? (
          <div className="take"><span>שלחנו קישור כניסה ל-<b><bdi>{email}</bdi></b>. פותחים את המייל ולוחצים על הקישור.</span></div>
        ) : (
          <>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--ink-2)" }}>
              מייל
              <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className="sel" style={{ padding: "10px 12px", fontSize: 15 }} placeholder="name@gmail.com" />
            </label>
            <button className="btn" disabled={state === "sending"}>{state === "sending" ? "שולח…" : "שלחו לי קישור כניסה"}</button>
            {state === "error" && <p className="foot" style={{ color: "var(--neg)" }}>{err}</p>}
            <p className="foot">הגישה פתוחה רק לישי ולנועה.</p>
          </>
        )}
      </form>
    </div>
  );
}
