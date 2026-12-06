import { timingSafeEqual } from "node:crypto";
import { runSync, errText } from "@/lib/financy-sync";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Operator trigger for the Financy sync, protected by SYNC_SECRET. Returns only counts or the error text.
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  const secret = process.env.SYNC_SECRET ?? "";
  const ok = secret.length >= 24 && key.length === secret.length && timingSafeEqual(Buffer.from(key), Buffer.from(secret));
  if (!ok) return new Response("Not found", { status: 404 });
  try {
    return Response.json({ ok: true, ...(await runSync()) });
  } catch (e) {
    return Response.json({ ok: false, error: errText(e) }, { status: 500 });
  }
}
