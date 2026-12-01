import { useMemo } from "react";
import Galaxy from "./Galaxy.jsx";
import Starfield from "./Starfield.jsx";

// Galaxy renders nothing when WebGL2 is unavailable (old GPU, remote desktop, blocked by policy).
// Probe once and fall back to the canvas-2D starfield so the login page is never an empty black box.
const hasWebGL2 = () => {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
};

export default function Backdrop() {
  const webgl = useMemo(hasWebGL2, []);
  if (!webgl) return <Starfield />;
  return (
    <div className="backdrop" aria-hidden="true">
      <Galaxy
        density={1}
        glowIntensity={0.3}
        flareIntensity={1}
        starSpeed={0.5}
        saturation={0}
        hueShift={0}
        twinkleIntensity={0.35}
        mouseRepulsion
        clickWarp
        transparent
      />
    </div>
  );
}
