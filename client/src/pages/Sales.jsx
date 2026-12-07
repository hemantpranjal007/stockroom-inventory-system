import { useEffect, useState } from "react";
import { api, inr } from "../api.js";
import PageHero from "../components/PageHero.jsx";
import { SkeletonRows, EmptyState } from "../components/Skeleton.jsx";

export default function Sales({ tick }) {
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [first, setFirst] = useState(true);

  const load = async (reset) => {
    setLoading(true); setErr("");
    try {
      const r = await api.sales({ limit: 25, from, to, before: reset ? undefined : cursor });
      setRows((prev) => (reset ? r.data : [...prev, ...r.data]));
      setCursor(r.nextCursor);
    } catch (e) { setErr(e.message); } finally { setLoading(false); setFirst(false); }
  };
  useEffect(() => { load(true); /* eslint-disable-next-line */ }, [tick, from, to]);

  return (
    <>
      <PageHero variant="sales" eyebrow="Ledger" title="Sales history"
        summary={rows.length ? <>{rows.length} invoice{rows.length === 1 ? "" : "s"} loaded{cursor ? " (more available)" : ""}, <b>{inr(rows.reduce((n, s) => n + s.total_paise, 0))}</b> total.</> : "No invoices in this range."}
        actions={<>
          <label className="inline">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="inline">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </>} />
      {err && <p className="error" role="alert">Could not load sales: {err}</p>}
      <div className="card flush table-card">
        <table>
          <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th className="r">Total</th><th className="r">Profit</th><th className="r">Margin</th><th></th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="mono">{s.invoice_no}</td><td><span className="av">{(s.customer || "W")[0].toUpperCase()}</span>{s.customer}</td>
                <td className="muted date-cell">{new Date(s.created_at).toLocaleString("en-IN")}</td>
                <td className="r">{inr(s.total_paise)}</td><td className="r">{inr(s.profit_paise)}</td><td className="r"><span className="margin">{s.total_paise ? Math.round((s.profit_paise / s.total_paise) * 100) : 0}%</span></td>
                <td className="r"><a className="tbl-link" href={api.invoiceUrl(s.id)} target="_blank" rel="noreferrer">PDF</a></td>
              </tr>
            ))}
            {first && <SkeletonRows rows={6} cols={7} />}
            {!first && !rows.length && !err && <tr><td colSpan={7}><EmptyState title="No sales in this range" hint="Complete a sale in Billing, or widen the date filter." /></td></tr>}
          </tbody>
        </table>
      </div>
      {cursor && <div className="row end" style={{ marginTop: 14 }}><button onClick={() => load(false)} disabled={loading}>{loading ? "Loading…" : "Load more"}</button></div>}
    </>
  );
}
