// Pure formatting helpers (no DOM, no d3) so they can be unit-tested with `node --test`.

export const fmtInt = (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-US"));

export const fmtPct = (p, digits = 0) =>
  p == null || Number.isNaN(p) ? "—" : `${(p * 100).toFixed(digits)}%`;

export const fmtScore = (s) => (s == null || Number.isNaN(s) ? "—" : s.toFixed(2));

export const fmtPrice = (v) => {
  if (v == null || Number.isNaN(v)) return "—";
  if (v === 0) return "Free";
  return `$${v.toFixed(2)}`;
};

/** Price bucket names come from the data as "$5-10"; show them with an en dash. */
export const fmtBucket = (b) => String(b).replace(/(\d)-(\d|\+)/, "$1–$2");

/** Ordinal percentile label, e.g. 62 -> "P62". */
export const fmtPercentile = (p) => (p == null ? "—" : `P${Math.round(p)}`);

/** Map a server validation message to the form field it concerns (messages start with the field label). */
export function fieldForError(message, fields) {
  for (const [name, spec] of Object.entries(fields)) {
    if (message.startsWith(spec.label)) return name;
  }
  if (/platform/i.test(message)) return "platforms";
  if (/label/i.test(message)) return "labels";
  return null;
}

/** Signed difference a − b, computed at full precision and only then rounded for display. */
export function fmtDelta(a, b, digits = 3) {
  const v = a - b;
  const r = Number(v.toFixed(digits));
  return `${r < 0 ? "−" : "+"}${Math.abs(r).toFixed(digits)}`;
}
