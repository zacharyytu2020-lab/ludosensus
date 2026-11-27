// Explorer data layer: filtered sums must agree with the Python-generated totals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { wilson, computeStats, allFilters, linksFor, topPartners, labelImportance, sumGrid, MIN_N }
  from "../../frontend/js/explorer/aggregate.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ex = JSON.parse(readFileSync(join(ROOT, "data", "explorer_stats.json"), "utf8"));
const imp = JSON.parse(readFileSync(join(ROOT, "data", "feature_importance.json"), "utf8"));

test("unfiltered stats equal the Python label totals (counts, shares and Wilson CI)", () => {
  const s = computeStats(ex, allFilters(ex));
  assert.equal(s.overall.n, ex.n_games);
  assert.ok(Math.abs(s.overall.share - ex.popular_share) < 1e-12);
  for (const [t, tot] of Object.entries(ex.label_totals)) {
    const l = s.labels[t];
    assert.equal(l.n, tot.n, t);
    assert.equal(l.pop, tot.n_popular, t);
    assert.ok(Math.abs(l.lo - tot.wilson_low) < 1e-12 && Math.abs(l.hi - tot.wilson_high) < 1e-12, t);
  }
  assert.equal(Object.keys(s.labels).length, 60);
});

test("price filter: buckets add up to the unfiltered total", () => {
  const all = allFilters(ex);
  const total = sumGrid(ex.cube.__all__, all).n;
  let sum = 0;
  for (let p = 0; p < ex.price_buckets.length; p++) sum += sumGrid(ex.cube.__all__, { ...all, prices: new Set([p]) }).n;
  assert.equal(sum, total);
});

test("year filter: single years add up to the unfiltered total", () => {
  const all = allFilters(ex);
  let sum = 0;
  for (let y = 0; y < ex.years.length; y++) sum += sumGrid(ex.cube.__all__, { ...all, yearFrom: y, yearTo: y }).n;
  assert.equal(sum, ex.n_games);
});

test("filtered label counts never exceed unfiltered counts, and low-sample flags follow MIN_N", () => {
  const f = { yearFrom: ex.years.indexOf(2024), yearTo: ex.years.indexOf(2025), prices: new Set([0]) };
  const s = computeStats(ex, f);
  for (const [t, l] of Object.entries(s.labels)) {
    assert.ok(l.n <= ex.label_totals[t].n);
    assert.equal(l.lowSample, l.n < MIN_N);
  }
});

test("wilson interval behaves", () => {
  assert.deepEqual(wilson(0, 0), [null, null]);
  const [lo, hi] = wilson(54, 100);
  assert.ok(lo < 0.54 && hi > 0.54 && lo > 0.43 && hi < 0.64);
});

test("links are unfiltered pairs above the lift threshold; partners sorted by lift", () => {
  const links = linksFor(ex, 2);
  assert.ok(links.length > 0 && links.every((p) => p.lift >= 2 && p.n >= ex.thresholds.min_pair_n));
  const part = topPartners(ex, "Horror", 5);
  assert.ok(part.length > 0 && part.every((p, i, a) => i === 0 || a[i - 1].lift >= p.lift));
});

test("label importance ranks the 60 labels from the model's MDI values", () => {
  const r = labelImportance(imp);
  assert.equal(Object.keys(r).length, 60);
  assert.equal(Math.min(...Object.values(r).map((v) => v.rank)), 1);
});

import { divergeColor, STOPS, LOW_SAMPLE, fmtPP } from "../../frontend/js/explorer/colors.js";

test("diverging colour scale: exact stops, clamping, missing values", () => {
  for (const [x, c] of STOPS) assert.equal(divergeColor(x).toLowerCase(), c.toLowerCase());
  assert.equal(divergeColor(0.9), divergeColor(0.2));
  assert.equal(divergeColor(-0.9), divergeColor(-0.2));
  assert.equal(divergeColor(null), LOW_SAMPLE);
  assert.equal(fmtPP(0.0423), "+4.2 pp");
  assert.equal(fmtPP(-0.1), "−10.0 pp");
});
