import { useEffect, useState } from "react";
import { api, inr } from "../api.js";

const empty = { sku: "", name: "", category: "General", cost_price: "", price: "", stock: 0, reorder_level: 5 };

export default function Products({ tick, refresh }) {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [form, setForm] = useState(null); // null | product (edit) | empty (new)
  const [err, setErr] = useState("");

  useEffect(() => {
    const t = setTimeout(() => api.products(q).then(setRows), 150);
    return () => clearTimeout(t);
  }, [q, tick]);

  const save = async (e) => {
    e.preventDefault(); setErr("");
    try {
      form.id ? await api.updateProduct(form.id, form) : await api.addProduct(form);
      setForm(null); refresh();
    } catch (x) { setErr(x.message); }
  };
  const adjust = async (p) => {
    const v = prompt(`Adjust stock for ${p.name} (use negative to remove):`, "10");
    if (v == null) return;
    try { await api.adjust(p.id, parseInt(v, 10)); refresh(); } catch (x) { alert(x.message); }
  };
  const del = async (p) => {
    if (!confirm(`Delete ${p.name}?`)) return;
    try { await api.deleteProduct(p.id); refresh(); } catch (x) { alert(x.message); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <div className="row"><h1>Products</h1>
        <div className="row gap">
          <input placeholder="Search name, SKU, category" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="primary" onClick={() => { setErr(""); setForm({ ...empty }); }}>+ New</button>
        </div>
      </div>
      <div className="card flush">
        <table>
          <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Stock</th><th></th></tr></thead>
          <tbody>
            {rows.map((p) => {
              const low = p.stock <= p.reorder_level;
              return (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td><td>{p.name}</td><td className="muted">{p.category}</td>
                  <td className="r">{inr(p.cost_price)}</td><td className="r">{inr(p.price)}</td>
                  <td className="r"><span className={low ? "pill warn" : "pill"}>{p.stock}{low ? " · low" : ""}</span></td>
                  <td className="r actions">
                    <button onClick={() => adjust(p)}>Stock</button>
                    <button onClick={() => { setErr(""); setForm(p); }}>Edit</button>
                    <button className="danger" onClick={() => del(p)}>Delete</button>
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="muted c">No products</td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="modal" onClick={() => setForm(null)}>
          <form className="card dlg" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h3>{form.id ? "Edit product" : "New product"}</h3>
            <label>SKU<input required disabled={!!form.id} value={form.sku} onChange={set("sku")} /></label>
            <label>Name<input required value={form.name} onChange={set("name")} /></label>
            <label>Category<input value={form.category} onChange={set("category")} /></label>
            <div className="row gap">
              <label>Cost<input required type="number" min="0" step="0.01" value={form.cost_price} onChange={set("cost_price")} /></label>
              <label>Price<input required type="number" min="0" step="0.01" value={form.price} onChange={set("price")} /></label>
            </div>
            <div className="row gap">
              {!form.id && <label>Opening stock<input type="number" min="0" value={form.stock} onChange={set("stock")} /></label>}
              <label>Reorder level<input type="number" min="0" value={form.reorder_level} onChange={set("reorder_level")} /></label>
            </div>
            {err && <p className="error">{err}</p>}
            <div className="row gap end"><button type="button" onClick={() => setForm(null)}>Cancel</button><button className="primary">Save</button></div>
          </form>
        </div>
      )}
    </>
  );
}
