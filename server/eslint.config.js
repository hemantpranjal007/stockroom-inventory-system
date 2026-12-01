// Flat config. Node globals are listed explicitly (no extra dependency) so `no-undef` stays strict:
// a typo'd variable is still an error, but legitimate Node built-ins are not.
const nodeGlobals = Object.fromEntries([
  "process", "console", "Buffer", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
  "URL", "URLSearchParams", "TextEncoder", "TextDecoder", "AbortController", "AbortSignal", "performance", "structuredClone",
  "fetch", "queueMicrotask", "globalThis",
].map((n) => [n, "readonly"]));

export default [
  { ignores: ["node_modules/**", "coverage/**"] },
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: nodeGlobals },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", caughtErrors: "none" }],
      eqeqeq: ["warn", "smart"],
    },
  },
];
