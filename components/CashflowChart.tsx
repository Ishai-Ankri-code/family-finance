"use client";
import { useState } from "react";
import { ils, monthLabel, compact } from "@/lib/format";

export interface Bar { month: string; income: number; expense: number; partial?: boolean; missing?: boolean }

// RTL bar chart: time runs right → left, like the rest of the page.
export default function CashflowChart({ data, selected, onSelect }: { data: Bar[]; selected?: string; onSelect?: (m: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 260, padT = 12, padB = 34, padX = 54;
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense])) * 1.08;
  const step = (W - padX - 10) / data.length;
  const bw = Math.min(26, step * 0.32);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  // index 0 sits on the right
  const cx = (i: number) => W - 10 - step * (i + 0.5);

  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="הכנסות מול הוצאות לפי חודש">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padX - 6} x2={W - 10} y1={y(t)} y2={y(t)} stroke="#DDE2E7" strokeDasharray={i === 0 ? "" : "3 4"} />
            <text x={padX - 10} y={y(t) + 4} fontSize="10.5" fill="#8A949E" textAnchor="end">{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const isSel = d.month === selected;
          const dim = selected && !isSel ? 0.45 : 1;
          return (
            <g key={d.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
               onClick={() => onSelect?.(d.month)} style={{ cursor: onSelect ? "pointer" : "default" }}>
              <rect x={cx(i) - step / 2} y={padT} width={step} height={H - padT - padB} fill={hover === i ? "#F4F6F8" : "transparent"} />
              {d.missing ? (
                <text x={cx(i)} y={y(0) - 8} fontSize="10" fill="#8A949E" textAnchor="middle">ממתין לסנכרון</text>
              ) : (
                <>
                  <rect x={cx(i) + 1} y={y(d.income)} width={bw} height={y(0) - y(d.income)} rx="3" fill="#1E6B45" opacity={0.85 * dim} />
                  <rect x={cx(i) - bw - 1} y={y(d.expense)} width={bw} height={y(0) - y(d.expense)} rx="3" fill="#B4232C" opacity={0.85 * dim} />
                </>
              )}
              <text x={cx(i)} y={H - 16} fontSize="11" fill={isSel ? "#173B57" : "#5F6B76"} fontWeight={isSel ? 700 : 400} textAnchor="middle">{monthLabel(d.month)}</text>
              {d.partial && <text x={cx(i)} y={H - 3} fontSize="9.5" fill="#8A949E" textAnchor="middle">עד היום</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && !data[hover].missing && (
        <div className="tip" style={{ top: 8, left: `${(cx(hover) / W) * 100}%`, transform: "translateX(-50%)" }}>
          <b>{monthLabel(data[hover].month)}</b>
          <div><span style={{ color: "#1E6B45" }}>הכנסות</span><bdi className="n">{ils(data[hover].income)}</bdi></div>
          <div><span style={{ color: "#B4232C" }}>הוצאות</span><bdi className="n">{ils(data[hover].expense)}</bdi></div>
          <div><span>נטו</span><bdi className="n">{ils(data[hover].income - data[hover].expense)}</bdi></div>
        </div>
      )}
    </div>
  );
}
