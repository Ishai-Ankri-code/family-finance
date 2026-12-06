"use server";
import { revalidatePath } from "next/cache";
import { getFinance } from "@/lib/finance";
import { runSync } from "@/lib/financy-sync";

// Manual "sync now" — only for signed-in household members.
export async function syncNow(): Promise<{ ok: boolean; text: string }> {
  const f = await getFinance();
  if (!f) return { ok: false, text: "אין הרשאה" };
  try {
    const r = await runSync();
    revalidatePath("/", "layout");
    return { ok: true, text: `עודכנו ${r.accounts} חשבונות ו-${r.transactions} תנועות` };
  } catch (e) {
    return { ok: false, text: `הסנכרון נכשל: ${String(e).slice(0, 160)}` };
  }
}
