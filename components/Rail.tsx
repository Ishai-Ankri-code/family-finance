"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import SignOut from "./SignOut";
import SyncButton from "./SyncButton";

const LINKS = [
  { href: "/", label: "דשבורד" },
  { href: "/net-worth", label: "הון ונכסים" },
  { href: "/cashflow", label: "הכנסות מול הוצאות" },
  { href: "/business", label: "העסק של נועה" },
  { href: "/review", label: "לבדיקה" },
  { href: "/account", label: "החשבון שלי" },
];

const PROVIDER: Record<string, string> = { hapoalim: "בנק הפועלים", "one-zero": "וואן זירו", mizrahi: "מזרחי טפחות" };
const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["מעודכן", "g"], EXPIRED: ["פג תוקף", "r"], REJECTED: ["נדחה", "a"],
};

export default function Rail({ reviewCount, connections, asOf, person }: {
  reviewCount: number; asOf: string; person: string;
  connections: { provider: string; status: string; fresh: string | null }[];
}) {
  const path = usePathname();
  const seen = new Set<string>();
  const conns = connections.filter((c) => {
    const k = c.provider + c.status;
    if (seen.has(k) || c.status === "REJECTED") return false;
    seen.add(k); return true;
  });
  return (
    <aside className="rail">
      <div className="mark">
        <i>א</i>
        <div><b>הכספים שלנו</b><span>ישי ונועה אנקרי</span></div>
      </div>
      <nav className="idx" aria-label="ניווט">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={path === l.href ? "on" : ""}>
            {l.label}
            {l.href === "/review" && reviewCount > 0 ? <em className="alert"><bdi className="n">{reviewCount}</bdi></em> : <em />}
          </Link>
        ))}
      </nav>
      <div className="sync">
        <h4>מקורות נתונים · Financy</h4>
        {conns.map((c) => (
          <div key={c.provider + c.status}>
            <span>{PROVIDER[c.provider] ?? c.provider}</span>
            <span className={`chip ${STATUS[c.status]?.[1] ?? "b"}`}>{STATUS[c.status]?.[0] ?? c.status}</span>
          </div>
        ))}
        <div><span>עודכן</span><span><bdi className="n">{asOf.slice(0, 10)} {asOf.slice(11, 16)}</bdi></span></div>
        <div><span>היסטוריה עד אוג׳ 26</span><span>Base44</span></div>
        <SyncButton />
      </div>
      <div className="conf" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><span>מחובר/ת: {person === "noa" ? "נועה" : "ישי"} · פרטי ומוגן</span><SignOut /></div>
    </aside>
  );
}
