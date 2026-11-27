// Pure data functions for the Data Explorer (no DOM, no d3) so they can be unit-tested with node.
// All numbers are sums of cells in explorer_stats.json (counts of games and of Popular games).

export const MIN_N = 30;   // below this many games a share is treated as low-sample

/** 95% Wilson score interval for k successes out of n (same formula as the Python script). */
export function wilson(k, n, z = 1.959963984540054) {
  if (!n) return [null, null];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [centre - half, centre + half];
}

/**
 * filters = { yearFrom: index into years, yearTo: index (inclusive), prices: Set of bucket indices }
 * grid = { n: [year][price], pop: [year][price] }
 */
export function sumGrid(grid, filters) {
  let n = 0, pop = 0;
  for (let y = filters.yearFrom; y <= filters.yearTo; y++) {
    for (const p of filters.prices) { n += grid.n[y][p]; pop += grid.pop[y][p]; }
  }
  return { n, pop };
}

export function byYear(grid, filters) {
  return grid.n.map((row, y) => {
    let n = 0, pop = 0;
    for (const p of filters.prices) { n += row[p]; pop += grid.pop[y][p]; }
    return { y, n, pop, share: n ? pop / n : null, inRange: y >= filters.yearFrom && y <= filters.yearTo };
  });
}

export function byPrice(grid, filters) {
  return grid.n[0].map((_, p) => {
    let n = 0, pop = 0;
    for (let y = filters.yearFrom; y <= filters.yearTo; y++) { n += grid.n[y][p]; pop += grid.pop[y][p]; }
    return { p, n, pop, share: n ? pop / n : null, inFilter: filters.prices.has(p) };
  });
}

export function allFilters(explorer) {
  return { yearFrom: 0, yearTo: explorer.years.length - 1, prices: new Set(explorer.price_buckets.map((_, i) => i)) };
}

/** Filtered statistics for every label plus the filtered all-games reference. */
export function computeStats(explorer, filters) {
  const overall = sumGrid(explorer.cube.__all__, filters);
  overall.share = overall.n ? overall.pop / overall.n : null;
  const labels = {};
  for (const [group, toks] of Object.entries(explorer.groups)) {
    for (const t of toks) {
      const g = explorer.cube[t];
      const s = sumGrid(g, filters);
      const [lo, hi] = wilson(s.pop, s.n);
      labels[t] = {
        token: t, group, n: s.n, pop: s.pop,
        share: s.n ? s.pop / s.n : null, lo, hi,
        lowSample: s.n < MIN_N,
        diff: s.n && overall.share != null ? s.pop / s.n - overall.share : null,
        years: byYear(g, filters),
        prices: byPrice(g, filters),
      };
    }
  }
  return { overall, labels };
}

/** Co-occurrence links (always over ALL games: the file holds unfiltered pairs). */
export function linksFor(explorer, minLift) {
  return explorer.pairs.filter((p) => p.lift >= minLift);
}

export function topPartners(explorer, token, k = 5) {
  return explorer.pairs
    .filter((p) => p.a === token || p.b === token)
    .map((p) => ({ ...p, other: p.a === token ? p.b : p.a }))
    .sort((x, y) => y.lift - x.lift)
    .slice(0, k);
}

/** Model reliance rank of each label among the 60 labels (1 = highest impurity importance). */
export function labelImportance(importance) {
  if (!importance) return {};
  const rows = importance.mdi.features.filter((r) => r.kind === "label").sort((a, b) => b.importance - a.importance);
  return Object.fromEntries(rows.map((r, i) => [r.feature, { importance: r.importance, rank: i + 1, of: rows.length }]));
}
