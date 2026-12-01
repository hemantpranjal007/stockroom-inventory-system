// Shimmering placeholder rows shown on first load instead of a blank/"No products" flash.
export function SkeletonRows({ rows = 5, cols = 5 }) {
  return Array.from({ length: rows }, (_, r) => (
    <tr key={r} className="skel-row" aria-hidden="true">
      {Array.from({ length: cols }, (_, c) => <td key={c}><span className="skel" style={{ width: `${40 + ((r * 7 + c * 13) % 45)}%` }} /></td>)}
    </tr>
  ));
}

export function EmptyState({ title, hint, action }) {
  return (
    <div className="empty-state">
      <div className="es-glyph" aria-hidden="true">∅</div>
      <b>{title}</b>
      {hint && <p className="muted">{hint}</p>}
      {action}
    </div>
  );
}
