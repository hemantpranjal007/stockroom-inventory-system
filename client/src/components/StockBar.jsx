/**
 * Stock level against the reorder threshold. The bar's full width = 2x reorder level (or stock if higher),
 * and a tick marks the reorder level, so "how close to reorder" is readable without a number.
 * State is conveyed by label + tone, not colour alone (WCAG 1.4.1).
 */
export default function StockBar({ stock, reorder, compact = false }) {
  const cap = Math.max(stock, reorder * 2, 1);
  const out = stock === 0, low = !out && stock <= reorder;
  const label = out ? "Out" : low ? "Low" : "OK";
  return (
    <div className={"stockbar" + (compact ? " compact" : "") + (out ? " out" : low ? " low" : "")} role="img"
      aria-label={`${stock} in stock, reorder at ${reorder}: ${label}`}>
      <div className="sb-track">
        <span className="sb-fill" style={{ width: `${Math.min(100, (stock / cap) * 100)}%` }} />
        <i className="sb-tick" style={{ left: `${(reorder / cap) * 100}%` }} />
      </div>
      {!compact && <span className="sb-label"><b>{stock}</b> <span className="sb-state">{label}</span></span>}
    </div>
  );
}
