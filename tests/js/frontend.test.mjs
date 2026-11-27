// Frontend unit tests (Node's built-in test runner, no packages):
//   node --test tests/js/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { fmtPct, fmtScore, fmtPrice, fmtBucket, fmtPercentile, fmtInt, fieldForError } from "../../frontend/js/format.js";
import { EXAMPLES } from "../../frontend/js/lab/examples.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const explorer = JSON.parse(readFileSync(join(ROOT, "data", "explorer_stats.json"), "utf8"));
const vocabulary = Object.values(explorer.groups).flat();

test("formatters", () => {
  assert.equal(fmtPct(0.5399), "54%");
  assert.equal(fmtPct(0.5399, 1), "54.0%");
  assert.equal(fmtPct(null), "—");
  assert.equal(fmtScore(0.748372), "0.75");
  assert.equal(fmtScore(NaN), "—");
  assert.equal(fmtPrice(0), "Free");
  assert.equal(fmtPrice(14.99), "$14.99");
  assert.equal(fmtBucket("$5-10"), "$5–10");
  assert.equal(fmtBucket("$40+"), "$40+");
  assert.equal(fmtPercentile(61.6), "P62");
  assert.equal(fmtInt(37826), "37,826");
});

test("server error messages map to the right form field", () => {
  const fields = { price: { label: "Store price in dataset (USD)" }, release_year: { label: "Release year" } };
  assert.equal(fieldForError("Store price in dataset (USD) must be between 0 and 1000.", fields), "price");
  assert.equal(fieldForError("Release year is required.", fields), "release_year");
  assert.equal(fieldForError("Select at least one platform (Windows, macOS or Linux).", fields), "platforms");
  assert.equal(fieldForError("Unknown label(s): x. Choose from the list.", fields), "labels");
});

test("fictional examples use only the model's exact label tokens", () => {
  assert.equal(vocabulary.length, 60);
  for (const ex of EXAMPLES) {
    for (const tok of ex.values.labels) assert.ok(vocabulary.includes(tok), `${ex.name}: ${tok}`);
    assert.ok(ex.values.windows || ex.values.mac || ex.values.linux, `${ex.name}: no platform`);
  }
});

// ---------- WCAG 2.x contrast of design tokens ----------
const css = readFileSync(join(ROOT, "frontend", "css", "tokens.css"), "utf8");
const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))[1];
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("text colours meet WCAG AA (4.5:1) on every surface", () => {
  const surfaces = ["bg", "surface", "surface-2"];
  for (const fg of ["text", "text-muted", "accent", "accent-2", "pink", "error", "gold", "text-faint"]) {
    for (const bg of surfaces) {
      const ratio = contrast(token(fg), token(bg));
      assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
    }
  }
});

test("primary button text meets AA on the accent fill", () => {
  assert.ok(contrast("#140A04", token("accent")) >= 4.5);
});

import { fibonacciSphere, lcg } from "../../frontend/js/viz/sphere.js";

test("decorative sphere geometry: unit vectors, deterministic seed", () => {
  const pts = fibonacciSphere(500);
  assert.equal(pts.length, 500);
  for (const p of pts) assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-9);
  const a = lcg(11), b = lcg(11);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

import { fmtDelta } from "../../frontend/js/format.js";

test("displayed metric differences equal full-precision differences, rounded once", () => {
  const info = JSON.parse(readFileSync(join(ROOT, "model", "model_info.json"), "utf8"));
  const tuned = Object.keys(info.test_results).find((k) => !k.startsWith("Dummy"));
  const T = info.test_results[tuned], D = info.test_results["Dummy (baseline)"];
  for (const k of ["F1", "Precision", "Recall", "Accuracy"]) {
    const exact = T[k] - D[k];
    assert.equal(fmtDelta(T[k], D[k]), `+${exact.toFixed(3)}`, k);
  }
  // Documented rounding case: subtracting the rounded F1 values (0.729 − 0.550 = 0.179) differs from the
  // full-precision difference (0.17809 → +0.178). The page explains this in a footnote.
  assert.equal((Number(T.F1.toFixed(3)) - Number(D.F1.toFixed(3))).toFixed(3), "0.179");
  assert.equal(fmtDelta(T.F1, D.F1), "+0.178");
  // Fairness gap shown as 0.100 comes from 0.0996 at full precision.
  const g = info.fairness_results.Paid.F1 - info.fairness_results.Free.F1;
  assert.equal(g.toFixed(3), "0.100");
  assert.ok(Math.abs(g - 0.0996) < 0.0001);
  assert.equal(fmtDelta(0.5, 0.75), "−0.250");
});
