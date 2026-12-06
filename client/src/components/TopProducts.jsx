import { useMemo } from "react";
import { inr } from "../api.js";

/** Ranked leaderboard. Bars scale to the leader; share is of the TOP-5 total shown, not of all revenue. */
export default function TopProducts({ data, totalRevenue , bare }) {
  const max = useMemo(() => Math.max(1, ...data.map((p) => p.revenue_paise)), [data]);
  return (
    <div className={bare ? "chart-bare" : "card chart-card"}>
      <div className="chart-head">
        <h3>Top products by revenue</h3>
        <span className="muted sm">share of all-time revenue</span>
      </div>
      {!data.length && <p className="muted">No sales yet.</p>}
      <ol className="rank">
        {data.map((p, i) => {
          const w = (p.revenue_paise / max) * 100;
          const share = totalRevenue ? Math.round((p.revenue_paise / totalRevenue) * 100) : 0;
          return (
            <li key={p.name} style={{ "--i": i }} className={i === 0 ? "lead" : ""}>
              <span className="rk">{String(i + 1).padStart(2, "0")}</span>
              <div className="rbody">
                <div className="rline"><span className="rname">{p.name}</span><span className="rval">{inr(p.revenue_paise)}</span></div>
                <div className="rtrack" role="img" aria-label={`${p.name}: ${inr(p.revenue_paise)}, ${share}% of revenue`}>
                  <span className="rfill" style={{ width: `${w}%`, opacity: 1 - i * 0.14 }} />
                </div>
                <div className="rmeta muted sm">{p.qty} unit{p.qty === 1 ? "" : "s"} · {share}% of revenue</div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
