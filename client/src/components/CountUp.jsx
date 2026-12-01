import { useEffect, useRef, useState } from "react";

// Eases a number from its previous value to the new one. Honors prefers-reduced-motion (snaps instantly).
export default function CountUp({ value, format = (v) => Math.round(v).toLocaleString("en-IN"), ms = 900 }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(value); from.current = value; return; }
    const start = performance.now(), a = from.current, b = Number(value) || 0;
    let raf;
    const step = (t) => {
      const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 3);   // easeOutCubic
      setShown(a + (b - a) * e);
      if (p < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{format(shown)}</>;
}
