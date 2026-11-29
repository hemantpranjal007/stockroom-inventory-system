import { useEffect, useState } from "react";
import { api, inr } from "../api.js";

export default function Sales({ tick }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.sales().then(setRows); }, [tick]);
  return (
    <>
      <h1>Sales history</h1>
      <div className="card flush">
        <table>
          <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th className="r">Total</th><th className="r">Profit</th><th></th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="mono">{s.invoice_no}</td><td>{s.customer}</td>
                <td className="muted">{new Date(s.created_at + "Z").toLocaleString("en-IN")}</td>
                <td className="r">{inr(s.total)}</td><td className="r">{inr(s.profit)}</td>
                <td className="r"><a href={`/api/sales/${s.id}/invoice`} target="_blank" rel="noreferrer">PDF</a></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="muted c">No sales yet</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
