import { useEffect, useRef } from "react";

/**
 * AsciiField: a gradient rendered as a field of glyphs. Brightness picks the character (light glyph
 * = dense/bright, blank = dark) and the alpha. Monochrome, original code, single 2D canvas.
 *
 * Shape: a bright dome at the top centre that decays to black, as a vertical falloff multiplied by a
 * horizontal bell. A slow travelling wave plus a cursor ripple move the brightness, so characters
 * shimmer between neighbouring ramp steps.
 *
 * Cost: cells are fixed-size, so the loop is O(cols*rows) fillText calls (~3-6k at 1280x260), run at
 * ~30fps, paused off-screen / when the tab is hidden, one still frame under prefers-reduced-motion.
 */
const RAMP = " .:-=+*#%@8";

export default function AsciiField({ cell = 11, fps = 30, className = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cols = 0, rows = 0, w = 0, h = 0, dpr = 1, raf = 0, visible = true, last = 0;
    const mouse = { x: -1, y: -1 };

    const hash = (x, y) => {                       // stable per-cell noise in [0,1)
      let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / (cell * 0.62)); rows = Math.ceil(h / cell);
      ctx.font = `${cell}px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace`;
      ctx.textBaseline = "top";
      draw(performance.now(), true);
    };

    function draw(t, still = false) {
      ctx.clearRect(0, 0, w, h);
      const cw = w / cols, time = still ? 0 : t * 0.00035;
      const mx = mouse.x < 0 ? -9 : mouse.x / cw, my = mouse.y < 0 ? -9 : mouse.y / cell;
      for (let j = 0; j < rows; j++) {
        const v = j / rows;                                        // 0 top .. 1 bottom
        for (let i = 0; i < cols; i++) {
          const u = i / cols;
          // dome: bright at top centre, falling away downward and toward the edges
          const bell = Math.exp(-Math.pow((u - 0.5) / 0.34, 2));
          let b = Math.pow(Math.max(0, 1 - v * 1.15), 1.6) * (0.35 + 0.65 * bell);
          // travelling wave + per-cell shimmer
          b += (Math.sin(u * 9 + time * 5 + v * 3) * 0.5 + 0.5) * 0.09 * b;
          b += (hash(i, j) - 0.5) * 0.22 * b + (hash(i + 31, j + 7) - 0.5) * 0.06 * Math.sin(time * 9 + i);
          // cursor ripple
          const dx = i - mx, dy = (j - my) * 1.6, d = Math.sqrt(dx * dx + dy * dy);
          if (d < 14) b += (1 - d / 14) * 0.45 * (0.6 + 0.4 * Math.sin(time * 18 - d));
          if (b <= 0.03) continue;
          const k = Math.min(RAMP.length - 1, Math.max(0, Math.floor(b * (RAMP.length - 1) * 1.15)));
          const ch = RAMP[k];
          if (ch === " ") continue;
          ctx.fillStyle = `rgba(255,255,255,${Math.min(0.95, 0.12 + b * 0.95).toFixed(3)})`;
          ctx.fillText(ch, i * cw, j * cell);
        }
      }
    }

    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || t - last < 1000 / fps) return;
      last = t; draw(t);
    };
    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      if (mouse.x < 0 || mouse.y < 0 || mouse.x > r.width || mouse.y > r.height) { mouse.x = -1; mouse.y = -1; }
    };

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 });
    io.observe(canvas);
    resize();
    if (!reduce) { raf = requestAnimationFrame(loop); window.addEventListener("pointermove", onMove, { passive: true }); }
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf); io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [cell, fps]);

  return <canvas ref={ref} className={`ascii-field ${className}`} aria-hidden="true" />;
}
