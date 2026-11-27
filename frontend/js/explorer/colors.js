// Diverging colour scale for "Popular share compared with the (filtered) average".
// Below average: crimson → pink; at average: sand; above average: gold → orange.
// Pure functions (no DOM, no d3) so they can be unit-tested.

export const STOPS = [
  [-0.20, "#D7263D"],   // crimson
  [-0.10, "#F28AA6"],   // pink
  [0.00, "#C9B8A3"],    // sand (average)
  [0.10, "#F2B84B"],    // gold
  [0.20, "#FF7835"],    // accent orange
];
export const LIMIT = 0.20;
export const LOW_SAMPLE = "#5A6170";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** diff = share − reference share (e.g. +0.05 = 5 percentage points above average). */
export function divergeColor(diff) {
  if (diff == null || Number.isNaN(diff)) return LOW_SAMPLE;
  const d = Math.max(-LIMIT, Math.min(LIMIT, diff));
  for (let i = 1; i < STOPS.length; i++) {
    const [x0, c0] = STOPS[i - 1], [x1, c1] = STOPS[i];
    if (d <= x1) {
      const t = (d - x0) / (x1 - x0);
      const a = hex(c0), b = hex(c1);
      return toHex(a.map((v, k) => v + (b[k] - v) * t));
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export function rgba(hexColor, alpha) {
  const [r, g, b] = hex(hexColor);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** "+4.2 pp" style label for a share difference. */
export const fmtPP = (diff) => (diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${Math.abs(diff * 100).toFixed(1)} pp`);
