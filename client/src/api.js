const j = async (r) => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
};
const send = (m, u, b) => fetch(u, { method: m, headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(j);
export const api = {
  products: (q = "") => fetch(`/api/products?q=${encodeURIComponent(q)}`).then(j),
  addProduct: (b) => send("POST", "/api/products", b),
  updateProduct: (id, b) => send("PUT", `/api/products/${id}`, b),
  deleteProduct: (id) => send("DELETE", `/api/products/${id}`),
  adjust: (id, delta, reason) => send("POST", `/api/products/${id}/stock`, { delta, reason }),
  lowStock: () => fetch("/api/low-stock").then(j),
  sell: (b) => send("POST", "/api/sales", b),
  sales: () => fetch("/api/sales").then(j),
  dashboard: () => fetch("/api/dashboard").then(j),
};
export const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
