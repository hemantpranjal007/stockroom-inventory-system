import { useRef } from "react";

/**
 * Bento tile: glass surface with a soft spotlight that tracks the pointer (CSS vars, no re-render).
 * `span` is a column span on the 12-col grid; `rows` an optional row span. `tone="hero"` brightens the border.
 */
export default function Tile({ span = 4, rows = 1, tone, title, aside, children, className = "", delay = 0, ...rest }) {
  const ref = useRef(null);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty("--mx", `${e.clientX - r.left}px`);
    ref.current.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <section ref={ref} onPointerMove={move}
      className={`bento-tile span-${span} ${tone ? "tone-" + tone : ""} ${className}`}
      style={{ "--span": span, "--rows": rows, animationDelay: `${delay}ms` }} {...rest}>
      {(title || aside) && (
        <header className="bt-head"><h3>{title}</h3>{aside}</header>
      )}
      {children}
    </section>
  );
}
