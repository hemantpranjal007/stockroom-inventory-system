import HeroField from "./HeroField.jsx";

/**
 * Compact page header over the monochrome GradientASCII field.
 * Props: variant (shape preset), eyebrow, title, summary (node), actions (node), children (right-side controls).
 */
export default function PageHero({ variant, eyebrow, title, summary, actions, children }) {
  return (
    <section className="hero hero-compact">
      <HeroField variant={variant} />
      <div className="hero-fade" aria-hidden="true" />
      <div className="hero-body">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="hero-title">{title}</h1>
        {summary && <p className="hero-sub">{summary}</p>}
        {(actions || children) && <div className="hero-cta">{actions}{children}</div>}
      </div>
    </section>
  );
}
