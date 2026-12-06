// Money crosses the wire as integer paise. Convert only for display / form input.
const TOKEN_KEY = "stockroom.token";
export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(t) { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); },
};

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

// Split-deploy support: when the client is built and hosted separately from the API (e.g. client on
// Vercel, API on Render/Fly), set VITE_API_URL to the API's origin at build time. Left empty, requests
// stay relative — which is what the Vite dev proxy and the single-port Docker image both expect.
const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const toUrl = (path) => BASE + path;

async function request(method, url, body) {
  const res = await fetch(toUrl(url), {
    method,
    headers: { "Content-Type": "application/json", ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && auth.token) onUnauthorized();
  if (!res.ok) {
    // No JSON body on a 5xx means the API process never answered (crashed / not started); the dev proxy
    // then returns a bare "Internal Server Error". Say so instead of showing a meaningless status text.
    if (data === null && res.status >= 500)
      throw new ApiError("Cannot reach the API server. Check that it is running (see the terminal for the error).", res.status);
    const first = data?.details?.[0];
    throw new ApiError(first?.path ? `${first.path}: ${first.message}` : data?.error || res.statusText, res.status, data?.details);
  }
  return data ?? {};
}

const qs = (o) => {
  const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
  return p.size ? `?${p}` : "";
};

export const api = {
  signup: (body) => request("POST", "/api/auth/signup", body),
  // login has a special case: HTTP 300 means the username collides across multiple shops and the
  // server needs a shopId to disambiguate. The generic request() helper throws on non-2xx, so we
  // handle the response inline here and return { ambiguous:true, shops:[{id,name}] } as a value.
  login: async (username, password, shopId) => {
    const res = await fetch(toUrl("/api/auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, ...(shopId != null ? { shopId } : {}) }),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 300 && data?.ambiguous) return data; // caller shows shop-picker
    if (!res.ok) {
      if (data === null && res.status >= 500)
        throw new ApiError("Cannot reach the API server. Check that it is running (see the terminal for the error).", res.status);
      const first = data?.details?.[0];
      throw new ApiError(first?.path ? `${first.path}: ${first.message}` : data?.error || res.statusText, res.status, data?.details);
    }
    return data ?? {};
  },
  me: () => request("GET", "/api/auth/me"),
  team: () => request("GET", "/api/users"),
  addMember: (b) => request("POST", "/api/users", b),
  rotateInvite: () => request("POST", "/api/shop/invite/rotate"),
  products: (q = "") => request("GET", `/api/products${qs({ q })}`),
  addProduct: (b) => request("POST", "/api/products", b),
  updateProduct: (id, b) => request("PUT", `/api/products/${id}`, b),
  deleteProduct: (id) => request("DELETE", `/api/products/${id}`),
  adjust: (id, delta, reason) => request("POST", `/api/products/${id}/stock`, { delta, reason }),
  lowStock: () => request("GET", "/api/low-stock"),
  sell: (b) => request("POST", "/api/sales", b),
  sales: (params = {}) => request("GET", `/api/sales${qs(params)}`),
  dashboard: (days = 14) => request("GET", `/api/dashboard${qs({ days })}`),
  invoiceUrl: (id) => toUrl(`/api/sales/${id}/invoice?token=${encodeURIComponent(auth.token || "")}`),
  // Multipart upload — cannot reuse request() since that sets Content-Type:application/json.
  // Let the browser/fetch set its own multipart boundary by omitting Content-Type entirely.
  importProducts: async (file) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(toUrl("/api/products/import"), {
      method: "POST",
      headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {},
      body: form,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (data === null && res.status >= 500)
        throw new ApiError("Cannot reach the API server.", res.status);
      throw new ApiError(data?.error || res.statusText, res.status, data?.details);
    }
    return data;
  },
};

// ---- money helpers ----
export const inr = (paise) =>
  "\u20B9" + (Number(paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inrWhole = (paise) =>
  "\u20B9" + Math.round(Number(paise || 0) / 100).toLocaleString("en-IN");
export const inrCompact = (paise) =>
  "\u20B9" + new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(Number(paise || 0) / 100);
export const rupeesToPaise = (v) => Math.round(parseFloat(v) * 100);
export const paiseToRupees = (p) => (p / 100).toFixed(2);
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);
