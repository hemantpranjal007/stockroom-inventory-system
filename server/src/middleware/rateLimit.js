// Fixed-window limiter keyed by IP. In-memory: fine for one instance; use Redis if you scale out.
export const rateLimit = ({ windowMs = 60_000, max = 10, message = "Too many attempts, try again shortly" } = {}) => {
  const hits = new Map();
  return (req, res, next) => {
    if (process.env.NODE_ENV === "test") return next();
    const now = Date.now();
    const key = req.ip;
    const e = hits.get(key);
    if (!e || now > e.reset) { hits.set(key, { n: 1, reset: now + windowMs }); return next(); }
    if (++e.n > max) {
      res.setHeader("Retry-After", Math.ceil((e.reset - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
};
