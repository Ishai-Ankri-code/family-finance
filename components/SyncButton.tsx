"use client";
import { useState, useTransition } from "react";
import { syncNow } from "@/app/(app)/sync/actions";

export default function SyncButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <button className="btn ghost sm" disabled={pending} onClick={() => start(async () => setMsg(await syncNow()))}>
        {pending ? "מסנכרן…" : "סנכרון עכשיו"}
      </button>
      {msg && <span style={{ color: msg.ok ? "var(--pos)" : "var(--neg)", fontSize: 11.5 }}>{msg.text}</span>}
    </div>
  );
}
