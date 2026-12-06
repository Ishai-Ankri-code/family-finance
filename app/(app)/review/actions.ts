"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";

// RLS ensures only Ishai and Noa can change a review decision.
export async function decide(id: string, decision: "keep" | "remove") {
  const sb = await supabaseServer();
  const { error } = await sb.from("transactions").update({ review_status: decision, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
