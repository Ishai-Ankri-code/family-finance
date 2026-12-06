// Pulls balances and transactions from the Financy Open Banking API into Supabase.
// Runs server-side only (Vercel Schedule). Bank data is read-only; we never store account numbers or national IDs.
import { createClient } from "@supabase/supabase-js";

const API = "https://api.open-finance.ai";
// Base44 history is the source of truth up to these months; Financy takes over after them.
const EXPENSES_FROM = "2026-09-01";
const INCOME_FROM = "2026-10-01";

type Owner = "ishai" | "noa" | "shared";
type FAccount = Record<string, any>;
type FTx = Record<string, any>;

export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  try { return JSON.stringify(e); } catch { return String(e); }
}

async function token() {
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: process.env.FINANCY_CLIENT_ID?.trim(),
      clientSecret: process.env.FINANCY_CLIENT_SECRET?.trim(),
      userId: process.env.FINANCY_USER_ID?.trim(),
    }),
  });
  if (!r.ok) {
    const body = (await r.text()).slice(0, 200); // Financy's error message; never includes our secret
    const missing = ["FINANCY_CLIENT_ID", "FINANCY_CLIENT_SECRET", "FINANCY_USER_ID"].filter((k) => !process.env[k]?.trim());
    throw new Error(`Financy auth failed: ${r.status} ${body}${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`);
  }
  return (await r.json()).accessToken as string;
}

async function pageAll(path: string, params: Record<string, string>, tok: string) {
  const items: any[] = [];
  let next: string | undefined;
  for (let i = 0; i < 200; i++) {
    const q = new URLSearchParams({ ...params, limit: "500", ...(next ? { nextPage: next } : {}) });
    const r = await fetch(`${API}/v2/data/${path}?${q}`, { headers: { Authorization: `Bearer ${tok}` } });
    if (!r.ok) throw new Error(`Financy ${path} failed: ${r.status}`);
    const j = await r.json();
    items.push(...(j.items ?? j.data ?? []));
    next = j.nextPage || undefined;
    if (!next) break;
  }
  return items;
}

// ---------- accounts ----------
const BANK: Record<string, string> = { hapoalim: "בנק הפועלים", "one-zero": "וואן זירו", mizrahi: "מזרחי טפחות", leumi: "בנק לאומי", max: "מקס", cal: "כאל", isracard: "ישראכרט" };
let OWNER_BY_NUMBER = new Map<string, Owner>();
const ownerOf = (a: FAccount): Owner => {
  const name = String(a.ownerInfo?.fullName ?? "");
  if (!name && OWNER_BY_NUMBER.has(a.accountNumber)) return OWNER_BY_NUMBER.get(a.accountNumber)!;
  if (name.includes(",")) return "shared";
  if (name.includes("נועה")) return "noa";
  return "ishai";
};
const last4 = (n: string) => String(n ?? "").replace(/\D/g, "").slice(-4);
function balanceOf(a: FAccount): number {
  const b: any[] = a.balances ?? [];
  const pick = (t: string, incl = false) => b.find((x) => x.balanceType === t && !!x.creditLimitIncluded === incl);
  const v = a.accountType === "CARD" ? pick("interimBooked") : pick("closingBooked") ?? pick("expected") ?? pick("forwardAvailable");
  return Number(v?.balanceAmount?.amount ?? 0);
}

function learnOwners(accounts: FAccount[]) {
  OWNER_BY_NUMBER = new Map();
  for (const a of accounts) {
    const name = String(a.ownerInfo?.fullName ?? "");
    if (name) OWNER_BY_NUMBER.set(a.accountNumber, name.includes(",") ? "shared" : name.includes("נועה") ? "noa" : "ishai");
  }
}

export function mapAccounts(accounts: FAccount[], fxUSD: number) {
  learnOwners(accounts);
  const rows: any[] = [];
  const loans = accounts.filter((a) => a.accountType === "LOAN" && a.loanType === "MORTGAGE");
  // mortgage tracks: parents carry the totals; children repeat them
  const parents = loans.filter((a) => !String(a.details ?? "").includes("parentLoanResourceId"));
  if (parents.length) {
    rows.push({
      key: "mortgage", owner: ownerOf(parents[0]), provider: parents[0].providerId, bank: BANK[parents[0].providerId] ?? parents[0].providerId,
      kind: "loan", name: `משכנתא (${parents.length} מסלולים)`, last4: last4(parents[0].accountNumber), currency: "ILS",
      balance: -parents.reduce((s, a) => s + balanceOf(a), 0),
    });
  }
  for (const a of accounts) {
    const kind = { CHECKING: "checking", CARD: "card", SAVINGS: "deposit", SECURITIES: "securities" }[a.accountType as string];
    if (!kind) continue;
    if (a.status === "blocked") continue;
    let balance = balanceOf(a), currency = a.currency === "ILY" ? "ILS" : a.currency;
    if (kind === "securities") {
      const pos: any[] = a.securityPositions ?? [];
      balance = pos.reduce((s, p) => {
        const v = Number(p.estimatedCurrentValue?.amount?.amount ?? 0);
        return s + (p.estimatedCurrentValue?.amount?.currency === "USD" ? v * fxUSD : v);
      }, 0);
      currency = "ILS";
    }
    if (kind === "card") balance = -Math.abs(balance);
    if (kind === "checking" && balance === 0 && !(a.transactions > 0)) continue;
    if (!["ILS", "USD"].includes(currency)) continue;
    rows.push({
      key: String(a.id).slice(-40), owner: ownerOf(a), provider: a.providerId, bank: BANK[a.providerId] ?? a.providerId, kind,
      name: kind === "card" ? (a.product ?? "כרטיס אשראי") : kind === "securities" ? "תיק ניירות ערך" : kind === "deposit" ? (a.product ?? "פיקדון") : currency === "USD" ? "עו״ש דולרי" : "עו״ש",
      last4: last4(a.accountNumber), currency, balance, credit_limit: a.creditLimit?.amount || null,
      matures: a.relatedDates?.contractEndDate?.slice(0, 10) ?? null,
    });
  }
  return rows;
}

// ---------- categories ----------
const SUB: Record<string, [string, string]> = {
  GROCERIES: ["קניות מזון בסופר", "fixed_luxury"], RESTAURANT: ["יציאות ומסעדות", "variable_luxury"], COFFEE_AND_SNACKS: ["יציאות ומסעדות", "variable_luxury"],
  BARS: ["יציאות ומסעדות", "variable_luxury"], ALCOHOL_AND_TOBACCO: ["יציאות ומסעדות", "variable_luxury"], FOOD_AND_DRINKS_OTHER: ["יציאות ומסעדות", "variable_luxury"],
  RENT: ["שכר דירה", "fixed_essential"], MORTGAGE: ["משכנתא", "fixed_essential"], COMMUNICATIONS: ["אינטרנט", "fixed_essential"], HOME: ["וועד בית", "fixed_essential"],
  RENOVATION_AND_REPAIRS: ["ריהוט ובית", "variable_luxury"], FURNITURE_AND_INTERIOR: ["ריהוט ובית", "variable_luxury"], GARDEN: ["ריהוט ובית", "variable_luxury"],
  PUBLIC_TRANSPORT: ["תחבורה ציבורית", "fixed_luxury"], FLIGHTS: ["חופשות וטיולים", "variable_luxury"], TAXI: ["מונית וקורקינט", "variable_luxury"], TRANSPORT_OTHER: ["מונית וקורקינט", "variable_luxury"],
  CLOTHES_AND_ACCESSORIES: ["קניות בגדים", "variable_luxury"], ELECTRONICS: ["קניות אלקטרוניקה", "variable_luxury"], BOOKS_AND_GAMES: ["קניות ספרים", "variable_luxury"],
  GIFTS: ["מתנות", "variable_luxury"], HOBBY_AND_SPORTS_EQUIPMENT: ["אימונים", "variable_luxury"], CULTURE_AND_EVENTS: ["הופעות ובילויים", "variable_luxury"],
  SPORTS_AND_FITNESS: ["אימונים", "variable_luxury"], VACATION: ["חופשות וטיולים", "variable_luxury"], LEISURE_OTHER: ["דמי מנוי", "variable_luxury"], HOBBIES: ["דמי מנוי", "variable_luxury"],
  HEALTHCARE: ["בריאות ותרופות", "fixed_luxury"], PHARMACY: ["פארם", "fixed_luxury"], EYECARE: ["בריאות ותרופות", "fixed_luxury"], BEAUTY: ["בריאות ותרופות", "fixed_luxury"],
  FEES: ["עמלות בנק", "fixed_luxury"], INTEREST_RATES: ["עמלות בנק", "fixed_luxury"], CHARITY: ["מתנות", "variable_luxury"], FINANCE_OTHER: ["העברה באינטרנט", "variable_luxury"],
  SAVINGS: ["העברה לחשבון חסכון", "savings"], CAPITAL_MARKET: ["השקעות", "savings"],
};
function purpose(t: FTx): string {
  try { return String(JSON.parse(t.description?.additionalInfo ?? "{}").purposeDescription ?? ""); } catch { return ""; }
}
// Everything that describes a line: checking rows often carry a generic description ("תשלום מידי") with the payee elsewhere.
function txText(t: FTx): string {
  return [t.merchantName, t.description?.description, t.creditorName, t.debtorName, purpose(t)].filter(Boolean).join(" ");
}
// Human label for the row: prefer the payee/payer over a generic bank description.
function label(t: FTx): string {
  const d = String(t.merchantName ?? t.description?.description ?? "").trim();
  const who = String(t.creditorName ?? t.debtorName ?? "").trim();
  return (who && who !== d ? `${d} · ${who}` : d) || purpose(t);
}
const norm = (s: string) => String(s ?? "").replace(/&/g, "AND");

export function categorize(t: FTx, ctx: { connectedCardProviders: Set<string> }): { category: string; type: string; skip?: boolean; review?: boolean } {
  const main = norm(t.changedCategory?.main ?? t.category?.main);
  const sub = norm(t.changedCategory?.sub ?? t.category?.sub);
  const text = txText(t);
  const amount = Math.abs(Number(t.amount?.chargedAmount?.amount ?? 0));
  if (t.type !== "CARD") { // checking-account lines (Financy type CHECKING)
    // card bill paid from checking: skip when that bank's cards are connected (already counted per purchase)
    if (/כאל|כ\.א\.ל|ישראכרט|מקס איט|לאומי קארד|אמריקן אקספרס|דיינרס/.test(text)) {
      if (/כאל|כ\.א\.ל/.test(text) && ctx.connectedCardProviders.has(t.providerId)) return { category: "", type: "", skip: true };
      return { category: "חיוב כרטיס לא מחובר", type: "variable_luxury", review: true };
    }
    if (/ISHAI ANKRI|לישי אנקרי|לחי ישי|העברה עצמית|בין חשבונות/i.test(text)) return { category: "", type: "", skip: true };
    if (/קניה\/|קנייה|ני"?ע-?קניה|רכישת מט/.test(text)) return { category: "השקעות", type: "savings" };
    if (/העב' לאחר-נייד/.test(text) && amount >= 9000 && amount <= 12000) return { category: "שכר דירה", type: "fixed_essential" };
    if (/משכנתא/.test(text)) return { category: "משכנתא", type: "fixed_essential" };
    if (/העברה|העב'/.test(text) && amount >= 20000) return { category: "העברה באינטרנט", type: "variable_luxury", review: true };
  }
  if (sub === "CREDIT_CARD_EXPENSES" || sub === "LOANS") return { category: "", type: "", skip: true }; // card bill / loan already counted elsewhere
  if (sub === "UTILITIES") return /ארנונה|עירי|מועצה/.test(text) ? { category: "ארנונה", type: "fixed_essential" } : /מים|מי /.test(text) ? { category: "מים", type: "fixed_essential" } : { category: "חשמל", type: "fixed_essential" };
  if (sub === "INSURANCE_AND_FEES") {
    if (/גמל|פנסיה|השתלמות/.test(text)) return { category: "מור גמל ופנסיה", type: "savings" };
    if (/דירה/.test(text)) return { category: "ביטוח דירה", type: "fixed_essential" };
    if (/רכב/.test(text)) return { category: "הוצאות רכב", type: "fixed_luxury" };
    return { category: "ביטוח רפואי", type: "fixed_essential" };
  }
  if (sub === "HEALTHCARE" && /ביטוח/.test(text)) return { category: "ביטוח רפואי", type: "fixed_essential" };
  if (sub === "HEALTHCARE" && /קופת חולים|מכבי|כללית|מאוחדת|לאומית/.test(text)) return { category: "קופת חולים", type: "fixed_essential" };
  if (sub === "CAR_AND_FUEL") return /דלק|פז|סונול|ten|yellow/i.test(text) ? { category: "דלק", type: "fixed_luxury" } : { category: "הוצאות רכב", type: "fixed_luxury" };
  if (/spotify|netflix|apple\.com|google|patreon|youtube|chatgpt|openai|claude/i.test(text)) return { category: "דמי מנוי", type: "variable_luxury" };
  if (/wolt|וולט/i.test(text)) return { category: "יציאות ומסעדות", type: "variable_luxury" };
  const m = SUB[sub];
  if (m) return { category: m[0], type: m[1] };
  if (main === "FOOD_AND_DRINKS") return { category: "יציאות ומסעדות", type: "variable_luxury" };
  return { category: "אחר", type: "variable_luxury" };
}

function incomeCategory(t: FTx): { category: string; transfer?: boolean; review?: boolean } {
  const text = txText(t);
  const main = norm(t.changedCategory?.main ?? t.category?.main);
  const amount = Number(t.amount?.chargedAmount?.amount ?? 0);
  if (/ביטול העברה|ISHAI ANKRI|מכירה\/|רכישת מט|זיכוי מס|העברה עצמית|בין חשבונות/i.test(text)) return { category: "העברה בין חשבונות", transfer: true };
  if (/משכורת/.test(text)) return { category: "משכורת ראשית" };
  if (/העברה/.test(text) && amount >= 20000) return { category: "העברה נכנסת", review: true };
  return { category: incomeCategoryBase(t, text, main) };
}

function incomeCategoryBase(t: FTx, text: string, main: string): string {
  if (/מילואים|מת"?ש|תגמול/.test(text)) return "מילואים";
  if (/ביטוח לאומי|בטוח לאומי|ב\. לאומי/.test(text)) return "ביטוח לאומי";
  if (main === "SALARY") return "משכורת ראשית";
  if (/שיק|צ'?ק/.test(text)) return "הפקדת שיק";
  if (/ריבית/.test(text)) return "ריבית";
  if (/דיבידנד/.test(text)) return "דיבידנד";
  if (main === "REIMBURSEMENTS") return "זיכוי";
  return "שונות";
}

export type Rule = { pattern: string; category: string; type: string };
const ruleKey = (s: string) => s.split(" | ")[0].split(";")[0].trim().toLowerCase().replace(/\s+/g, " ");
const PROTECTED = new Set(["שכר דירה", "משכנתא", "השקעות", "חיוב כרטיס לא מחובר"]);
// Merchant -> category learned from the household's own Base44 history (table merchant_rules).
export function applyRules(desc: string, rules: Rule[]): Rule | undefined {
  const k = ruleKey(desc);
  if (!k) return;
  const exact = rules.find((r) => r.pattern.trim() === k.slice(0, 24).trim());
  if (exact) return exact;
  return rules.filter((r) => r.pattern.trim().length >= 6 && k.startsWith(r.pattern.trim())).sort((a, b) => b.pattern.length - a.pattern.length)[0];
}

export function mapTransactions(txs: FTx[], ownerByAccount: Map<string, Owner>, connectedCardProviders: Set<string>, rules: Rule[] = []) {
  // The same bank line can arrive through two Financy connections with different ids.
  // Collapse rows that share account/date/amount/description, keeping as many as the busiest single connection reported.
  const groups = new Map<string, FTx[]>();
  for (const t of txs) {
    if (t.isDuplicate) continue;
    let ref = "";
    try { ref = JSON.parse(t.details ?? "{}").referenceId || ""; } catch { /* none */ }
    const date = (t.date?.transactionDate ?? t.date?.bookingDate ?? t.date?.valueDate ?? "").slice(0, 10);
    const amt = Number(t.amount?.chargedAmount?.amount ?? 0).toFixed(2);
    const desc = String(t.merchantName ?? t.description?.description ?? "").trim();
    const gk = ref ? `${t.accountId}|ref:${ref}` : `${t.accountId}|${date}|${amt}|${desc}`;
    if (!groups.has(gk)) groups.set(gk, []);
    groups.get(gk)!.push(t);
  }
  const out: any[] = [];
  for (const [gk, list] of groups) {
    const perConn = new Map<string, FTx[]>();
    for (const t of list) { const c = String(t.connectionId); if (!perConn.has(c)) perConn.set(c, []); perConn.get(c)!.push(t); }
    const keep = [...perConn.values()].sort((a, b) => b.length - a.length)[0];
    keep.forEach((t, i) => {
      const key = `${gk}|${i}`;
      const date = (t.date?.transactionDate ?? t.date?.bookingDate ?? t.date?.valueDate ?? "").slice(0, 10);
      if (!date) return;
      const amount = Number(t.amount?.chargedAmount?.amount ?? 0);
      const owner = ownerByAccount.get(t.accountId) ?? "shared";
      const description = label(t).slice(0, 120);
      const base = { source: "financy", owner, month: date.slice(0, 7), date, description, account_key: String(t.accountId).slice(-40), external_ref: key.slice(0, 300) };
      const id = `fy-${hash(key)}`;
      if (amount < 0 || (t.type === "CARD" && amount !== 0)) {
        if (date < EXPENSES_FROM) return;
        const c = categorize(t, { connectedCardProviders });
        if (c.skip) return;
        if (!c.review && !PROTECTED.has(c.category)) {
          const r = applyRules(String(t.merchantName ?? t.description?.description ?? ""), rules);
          if (r) { c.category = r.category; c.type = r.type; }
          else if (c.category === "אחר" && /פז |yellow|דלק|סונול|דור אלון|ten /i.test(txText(t))) { c.category = "דלק"; c.type = "fixed_luxury"; }
        }
        out.push({ id, ...base, kind: "expense", category: c.category, type: c.type, amount: -amount, is_transfer: false,
          flags: c.review ? ["needs_review"] : [], review_status: c.review ? "open" : null });
      } else if (amount > 0) {
        if (date < INCOME_FROM) return;
        const c = incomeCategory(t);
        out.push({ id, ...base, kind: "income", category: c.category, type: null, amount, is_transfer: !!c.transfer,
          flags: c.review ? ["needs_review"] : [], review_status: c.review ? "open" : null });
      }
    });
  }
  return out;
}

function hash(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 + s.charCodeAt(i), 2246822519); }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

export async function runSync() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const run = await sb.from("sync_runs").insert({ status: "running" }).select("id").single();
  if (run.error) throw new Error(`sync_runs insert: ${errText(run.error)}`);
  try {
    const tok = await token();
    const fxUSD = 3.29; // refined from securities quotes below when available
    const accounts = await pageAll("accounts", {}, tok);
    const quoted = accounts.flatMap((a) => a.securityPositions ?? []).map((p: any) => Number(p.financialInstrument?.exchangeRates?.exchangeRate)).find((x: number) => x > 0);
    const fx = quoted || fxUSD;
    const live = mapAccounts(accounts, fx).map((r) => ({ ...r, updated_at: new Date().toISOString() }));
    const del = await sb.from("live_accounts").delete().neq("key", "");
    if (del.error) throw new Error(`live_accounts delete: ${errText(del.error)}`);
    if (live.length) {
      const ins = await sb.from("live_accounts").insert(live);
      if (ins.error) throw new Error(`live_accounts insert: ${errText(ins.error)}`);
    }

    const ownerByAccount = new Map<string, Owner>(accounts.map((a) => [a.id, ownerOf(a)]));
    const connectedCardProviders = new Set<string>(accounts.filter((a) => a.accountType === "CARD" && a.status !== "blocked").map((a) => a.providerId));
    const txs = await pageAll("transactions", { dateFrom: EXPENSES_FROM < INCOME_FROM ? EXPENSES_FROM : INCOME_FROM, dateTo: new Date().toISOString().slice(0, 10) }, tok);
    const rq = await sb.from("merchant_rules").select("pattern,category,type");
    if (rq.error) throw new Error(`merchant_rules: ${errText(rq.error)}`);
    const rows = mapTransactions(txs, ownerByAccount, connectedCardProviders, rq.data as Rule[]);
    // upsert; keep any category a person changed by hand (manual rows are never overwritten)
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from("transactions").upsert(rows.slice(i, i + 500), { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(`transactions upsert: ${errText(error)}`);
    }
    const statusRes = await fetch(`${API}/v2/data/connections`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const connections = (statusRes?.items ?? []).map((c: any) => ({ provider: c.providerId, status: c.status, fresh: c.dataThrough ?? c.fetchedUntil ?? null }));
    await sb.from("sync_runs").update({ status: "ok", finished_at: new Date().toISOString(), inserted: rows.length, detail: { connections, fx: { USD: fx }, accounts: live.length } }).eq("id", run.data?.id);
    return { accounts: live.length, transactions: rows.length };
  } catch (e) {
    await sb.from("sync_runs").update({ status: "error", finished_at: new Date().toISOString(), detail: { error: errText(e) } }).eq("id", run.data?.id);
    throw new Error(errText(e));
  }
}
