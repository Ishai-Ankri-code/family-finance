// Formatting helpers (safe to import from client components)
const HE_MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
export const monthLabel = (m: string) => `${HE_MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
export const ils = (n: number, digits = 0) =>
  `${n < -0.005 ? "-" : ""}₪${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
export const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `₪${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `₪${Math.round(n / 1e3)}K`;
  return ils(n);
};
