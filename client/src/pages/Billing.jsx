import { useEffect, useMemo, useState } from "react";
import { api, inr } from "../api.js";

export default function Billing({ tick, refresh }) {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState({}); // id -> qty
  const [customer, setCustomer] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);

  useEffect(() => { api.products().then(setProducts); }, [tick]);
  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);

  const add = (p) => {
    const cur = cart[p.id] || 0;
    if (cur + 1 > p.stock) return setErr(`Only ${p.stock} of ${p.name} in stock`);
    setErr(""); setCart({ ...cart, [p.id]: cur + 1 });
  };
  const setQty = (id, v) => {
    const n = Math.max(0, Math.min(parseInt(v || 0, 10), byId[id].stock));
    const c = { ...cart }; n ? (c[id] = n) : delete c[id]; setCart(c);
  };
  const lines = Object.entries(cart).map(([id, qty]) => ({ p: byId[id], qty })).filter((l) => l.p);
  const total = lines.reduce((s, l) => s + l.p.price * l.qty, 0);

  const checkout = async () => {
    setErr("");
    try {
      const s = await api.sell({ customer, items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })) });
      setDone(s); setCart({}); setCustomer(""); refresh();
    } catch (x) { setErr(x.message); }
  };

  const shown = products.filter((p) => (p.name + p.sku).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <h1>Billing</h1>
      <div className="grid billing">
        <div>
          <input className="full" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tiles">
            {shown.map((p) => (
              <button key={p.id} className="tile" disabled={p.stock === 0} onClick={() => add(p)}>
                <div>{p.name}</div>
                <div className="muted sm">{p.sku} · {p.stock} left</div>
                <div className="price">{inr(p.price)}</div>
              </button>
            ))}
          </div>
        </div>
        <div className="card cart">
          <h3>Cart</h3>
          <input placeholder="Customer (optional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />
          {lines.length === 0 && <p className="muted">Select products to add.</p>}
          {lines.map(({ p, qty }) => (
            <div className="line" key={p.id}>
              <div>{p.name}<div className="muted sm">{inr(p.price)}</div></div>
              <input type="number" min="0" max={p.stock} value={qty} onChange={(e) => setQty(p.id, e.target.value)} />
              <div className="r">{inr(p.price * qty)}</div>
            </div>
          ))}
          <div className="total"><span>Total</span><span>{inr(total)}</span></div>
          {err && <p className="error">{err}</p>}
          <button className="primary full" disabled={!lines.length} onClick={checkout}>Complete sale</button>
          {done && (
            <p className="ok">Sale {done.invoice_no} recorded ·{" "}
              <a href={`/api/sales/${done.id}/invoice`} target="_blank" rel="noreferrer">Open invoice PDF</a></p>
          )}
        </div>
      </div>
    </>
  );
}
