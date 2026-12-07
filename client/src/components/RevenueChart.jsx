import { useId, useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { inr, inrCompact } from "../api.js";
import { ChartTip, shortDay } from "./charts.jsx";

const RANGES = [7, 14, 30];

/** Revenue (bright area) vs profit (dashed). Range switch re-queries the API. Peak day is marked with a label. */
export default function RevenueChart({ data, days, onDays, loading , bare }) {
  const gid = useId().replace(/:/g, "");
  const { peak, peakIdx } = useMemo(() => {
    let idx = -1;
    data.forEach((p, i) => {
      if (idx === -1 || p.revenue_paise > data[idx].revenue_paise) idx = i;
    });
    return { peak: idx >= 0 ? data[idx] : null, peakIdx: idx };
  }, [data]);
  const totals = useMemo(() => ({
    rev: data.reduce((n, p) => n + p.revenue_paise, 0),
    pro: data.reduce((n, p) => n + p.profit_paise, 0),
  }), [data]);
  const margin = totals.rev ? Math.round((totals.pro / totals.rev) * 100) : 0;

  return (
    <div className={bare ? "chart-bare" : "card chart-card"}>
      <div className="chart-head">
        <div>
          <h3>Revenue &amp; profit</h3>
          <div className="chart-stats">
            <span><i className="key solid" />Revenue <b>{inr(totals.rev)}</b></span>
            <span><i className="key dash" />Profit <b>{inr(totals.pro)}</b></span>
            <span className="muted">Margin <b>{margin}%</b></span>
          </div>
        </div>
        <div className="segmented" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r} className={r === days ? "on" : ""} onClick={() => onDays(r)} aria-pressed={r === days}>{r}d</button>
          ))}
        </div>
      </div>

      <div className={"chart-body" + (loading ? " is-loading" : "")}>
        <ResponsiveContainer width="100%" height={290}>
          <AreaChart data={data} margin={{ top: 24, right: 28, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`${gid}r`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fafafa" stopOpacity=".34" /><stop offset="1" stopColor="#fafafa" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${gid}p`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#9a9a9a" stopOpacity=".18" /><stop offset="1" stopColor="#9a9a9a" stopOpacity="0" />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#ffffff10" strokeDasharray="2 6" vertical={false} />
            <XAxis dataKey="d" tickFormatter={shortDay} tick={{ fill: "#b3b3b3", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={22} />
            <YAxis tickFormatter={inrCompact} tick={{ fill: "#b3b3b3", fontSize: 12 }} width={52} tickLine={false} axisLine={false} domain={[0, "auto"]} />
            <Tooltip cursor={{ stroke: "#ffffff55", strokeDasharray: "3 4" }}
              content={({ active, payload, label }) => active && payload?.length ? (
                <ChartTip active title={shortDay(label)} rows={[
                  { label: "Revenue", value: inr(payload.find((p) => p.dataKey === "revenue_paise")?.value) },
                  { label: "Profit", value: inr(payload.find((p) => p.dataKey === "profit_paise")?.value), mute: true },
                ]} />) : null} />
            <Area type="monotone" dataKey="profit_paise" stroke="#9a9a9a" strokeWidth={1.8} strokeDasharray="5 4"
              fill={`url(#${gid}p)`} dot={false} activeDot={{ r: 4, fill: "#0e0e0e", stroke: "#9a9a9a", strokeWidth: 2 }} isAnimationActive animationDuration={700} />
            <Area type="monotone" dataKey="revenue_paise" stroke="#fafafa" strokeWidth={2.4}
              fill={`url(#${gid}r)`} dot={false} activeDot={{ r: 5, fill: "#0e0e0e", stroke: "#fafafa", strokeWidth: 2.5 }} isAnimationActive animationDuration={900} />
            {peak && peak.revenue_paise > 0 && (
              <ReferenceDot x={peak.d} y={peak.revenue_paise} r={5} fill="#fafafa" stroke="#0e0e0e" strokeWidth={2}
                label={({ viewBox }) => {
                  const cx = viewBox.x + viewBox.width / 2;
                  const cy = viewBox.y + viewBox.height / 2;
                  const isRight = data.length > 2 && peakIdx >= data.length - 2;
                  const isLeft = data.length > 2 && peakIdx <= 1;
                  const anchor = isRight ? "end" : isLeft ? "start" : "middle";
                  return (
                    <text x={cx} y={cy - 10} textAnchor={anchor} fill="#fafafa" fontSize={12} fontFamily="Inter, sans-serif">
                      {`Peak ${inrCompact(peak.revenue_paise)}`}
                    </text>
                  );
                }} />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
