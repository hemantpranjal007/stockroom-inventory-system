import { useMemo } from "react";
import GradientASCII from "./GradientASCII.jsx";
import AsciiField from "./AsciiField.jsx";

// Ramp keeps the original blue palette's CIE-Lab lightness at every stop, chroma removed:
// #1e3fd8 -> #545454, #f6f8ff -> #f8f8f8, #a5d8ff -> #d2d2d2, #38bdf8 -> #b1b1b1.
export const MONO_RAMP = ["#545454", "#f8f8f8", "#d2d2d2", "#b1b1b1"];

// One shape per page so each header has its own silhouette while sharing the same renderer.
// (shapes exported by the component: horizon | pinch | rise | eclipse)
const PAGE_STYLE = {
  dashboard: { shape: "horizon", characters: " =+xX0S8#@", cellSize: 18, density: 0.8 },
  products:  { shape: "rise",    characters: " .:-=+*#%@", cellSize: 14, density: 0.75 },
  billing:   { shape: "pinch",   characters: " =+xX0S8#@", cellSize: 14, density: 0.8 },
  sales:     { shape: "eclipse", characters: " .+x0$8#@",  cellSize: 14, density: 0.75 },
  team:      { shape: "horizon", characters: " .:oO0@#",   cellSize: 14, density: 0.7 },
};

const hasWebGL2 = () => {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
};

// GradientASCII needs WebGL2 and draws nothing without it; fall back to the canvas-2D glyph field.
export default function HeroField({ variant = "dashboard" }) {
  const webgl = useMemo(hasWebGL2, []);
  if (!webgl) return <AsciiField />;
  const s = PAGE_STYLE[variant] || PAGE_STYLE.dashboard;
  return (
    <div className="hero-ascii" aria-hidden="true">
      <GradientASCII colors={MONO_RAMP} {...s} clickEffect="none" grain={0.08} intro={false} />
    </div>
  );
}
