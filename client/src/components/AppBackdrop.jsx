import MeshBackdrop from "./MeshBackdrop.jsx";

/**
 * Persistent background for the signed-in shell, mounted once so tab changes never rebuild it.
 * Deliberately different from the login Galaxy: a quiet constellation network (suits inventory
 * flow) layered over two slow aurora light fields. Pure CSS + one 2D canvas, so it never competes
 * with the Galaxy's WebGL context and works without WebGL.
 */
export default function AppBackdrop({ enabled }) {
  if (!enabled) return null;
  return (
    <div className="app-backdrop" aria-hidden="true">
      <div className="aurora a1" />
      <div className="aurora a2" />
      <div className="aurora a3" />
      <MeshBackdrop />
      <div className="grain" />
    </div>
  );
}
