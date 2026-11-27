// Respect the user's reduced-motion preference everywhere.
export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const duration = (ms) => (reducedMotion() ? 0 : ms);
