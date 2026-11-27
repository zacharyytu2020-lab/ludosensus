// 03 Data Explorer: Game Galaxy + context panel + table view + conventional charts.
// Statistics under price/year filters are labelled FILTERED; co-occurrence links are UNFILTERED
// (computed over all games); model-reliance ticks are MODEL RELIANCE; particles are DECORATIVE.
import { computeStats, allFilters, linksFor, topPartners, labelImportance, wilson, MIN_N } from "../explorer/aggregate.js";
import { divergeColor, fmtPP, STOPS, LIMIT } from "../explorer/colors.js";
import { createGalaxy } from "../viz/galaxy.js";
import { renderYearTrend, renderPriceGroups, renderRanking, renderSpark } from "../viz/explorer-charts.js";
import { fmtInt, fmtPct, fmtBucket } from "../format.js";

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const badge = (kind, text) => el("span", `badge ${kind} mono`, text);
const GROUP_SHORT = { "Genres": "Genres", "Store features": "Store features", "Descriptive tags": "Tags" };

export function initExplorer(boot) {
  const ex = boot.explorer_stats;
  const root = document.getElementById("explorer-root");
  if (!ex) { root.append(el("p", "notice notice--error", "Explorer statistics are missing.")); return; }

  const ranks = labelImportance(boot.feature_importance);
  const yearLabel = (i) => (typeof ex.years[i] === "number" ? String(ex.years[i]) : "≤2004");
  const state = {
    filters: allFilters(ex), minLift: 2, groupFocus: null,
    layers: { rays: true, links: true, model: true }, // Phones start in Table view (labels are easier to find there); desktop keeps the Galaxy as default.
    focus: null, selected: null, view: window.matchMedia("(max-width: 760px)").matches ? "table" : "galaxy",
    showAllRanks: false, sort: { key: "share", dir: -1 },
  };
  let stats = computeStats(ex, state.filters);

  // ------------------------------------------------------------------ filters bar
  const bar = el("div", "ex-filters");
  const fPrice = el("div", "ex-filter");
  fPrice.append(el("span", "ex-filter__label mono", "Stored price"));
  const priceChips = el("div", "seg");
  const chipAll = el("button", "seg__btn", "All");
  chipAll.type = "button";
  priceChips.append(chipAll);
  const priceBtns = ex.price_buckets.map((b, i) => {
    const btn = el("button", "seg__btn", fmtBucket(b));
    btn.type = "button";
    btn.addEventListener("click", () => {
      const all = state.filters.prices.size === ex.price_buckets.length;
      const next = all ? new Set([i]) : new Set(state.filters.prices);
      if (!all) { next.has(i) ? next.delete(i) : next.add(i); }
      state.filters.prices = next.size ? next : new Set(ex.price_buckets.map((_, k) => k));
      refresh();
    });
    priceChips.append(btn);
    return btn;
  });
  chipAll.addEventListener("click", () => { state.filters.prices = new Set(ex.price_buckets.map((_, k) => k)); refresh(); });
  fPrice.append(priceChips);

  const fYear = el("div", "ex-filter");
  fYear.append(el("span", "ex-filter__label mono", "Release years"));
  const yWrap = el("div", "ex-years");
  const mkSel = (aria) => {
    const s = el("select", "input input--sm");
    s.setAttribute("aria-label", aria);
    ex.years.forEach((_, i) => { const o = el("option", null, yearLabel(i)); o.value = String(i); s.append(o); });
    return s;
  };
  const yFrom = mkSel("From year"), yTo = mkSel("To year");
  yFrom.value = "0"; yTo.value = String(ex.years.length - 1);
  const onYear = () => {
    let a = Number(yFrom.value), b = Number(yTo.value);
    if (a > b) [a, b] = [b, a];
    state.filters.yearFrom = a; state.filters.yearTo = b;
    yFrom.value = String(a); yTo.value = String(b);
    refresh();
  };
  yFrom.addEventListener("change", onYear); yTo.addEventListener("change", onYear);
  yWrap.append(yFrom, el("span", "ex-years__to mono", "to"), yTo);
  fYear.append(yWrap);

  const fGroup = el("div", "ex-filter");
  fGroup.append(el("span", "ex-filter__label mono", "Highlight"));
  const gSeg = el("div", "seg");
  const groupBtns = [[null, "All"], ...Object.keys(ex.groups).map((g) => [g, GROUP_SHORT[g] ?? g])].map(([g, name]) => {
    const b = el("button", "seg__btn", name);
    b.type = "button";
    b.addEventListener("click", () => { state.groupFocus = g; syncControls(); galaxy.update(stats, { groupFocus: g, animate: false }); });
    gSeg.append(b);
    return [g, b];
  });
  fGroup.append(gSeg);

  const fLayers = el("div", "ex-filter");
  fLayers.append(el("span", "ex-filter__label mono", "Layers"));
  const lSeg = el("div", "seg");
  const layerBtns = [["rays", "Year rays"], ["links", "Links"], ["model", "Model ring"]].map(([k, name]) => {
    const b = el("button", "seg__btn seg__btn--toggle", name);
    b.type = "button";
    b.addEventListener("click", () => { state.layers[k] = !state.layers[k]; syncControls(); galaxy.update(stats, { layers: state.layers, animate: false }); });
    lSeg.append(b);
    return [k, b];
  });
  const liftSel = el("select", "input input--sm ex-lift");
  liftSel.setAttribute("aria-label", "Link strength threshold");
  [[1.5, "Lift ≥ 1.5"], [2, "Lift ≥ 2"], [3, "Lift ≥ 3"]].forEach(([v, t]) => { const o = el("option", null, t); o.value = String(v); liftSel.append(o); });
  liftSel.value = "2";
  liftSel.addEventListener("change", () => { state.minLift = Number(liftSel.value); galaxy.update(stats, { links: linksFor(ex, state.minLift), animate: false }); renderLegend(); });
  lSeg.append(liftSel);
  fLayers.append(lSeg);

  const reset = el("button", "btn btn--ghost btn--sm ex-reset", "Reset");
  reset.type = "button";
  reset.addEventListener("click", () => {
    state.filters = allFilters(ex); state.groupFocus = null; state.minLift = 2; liftSel.value = "2";
    state.layers = { rays: true, links: true, model: true };
    yFrom.value = "0"; yTo.value = String(ex.years.length - 1);
    galaxy.select(null); state.selected = null;
    galaxy.update(computeStats(ex, state.filters), { groupFocus: null, layers: state.layers, links: linksFor(ex, 2), animate: false });
    refresh();
  });

  bar.append(fPrice, fYear, fGroup, fLayers, reset);

  const summary = el("p", "ex-summary");

  // ------------------------------------------------------------------ main stage
  const main = el("div", "ex-main");
  const stage = el("div", "ex-stage");
  const stageBar = el("div", "ex-stage__bar");
  const viewSeg = el("div", "seg seg--view");
  const vGal = el("button", "seg__btn", "Galaxy"); vGal.type = "button";
  const vTab = el("button", "seg__btn", "Table view"); vTab.type = "button";
  viewSeg.append(vGal, vTab);
  stageBar.append(badge("badge--hist", "Historical data · aggregates only"), viewSeg);
  const galaxyHost = el("div", "galaxy");
  galaxyHost.id = "galaxy";
  const tableHost = el("div", "ex-table table-wrap");
  tableHost.hidden = true;
  const legend = el("div", "ex-legend");
  // Mobile only (CSS): compact readout of the selected label directly under the Galaxy.
  const readout = el("div", "gx-readout");
  readout.setAttribute("aria-live", "polite");
  // Legend in a <details>: always open (toggle hidden) on desktop, collapsed by default on phones.
  const legendBox = el("details", "ex-legend-box");
  const phoneMQ = window.matchMedia("(max-width: 760px)");
  legendBox.open = !phoneMQ.matches;
  phoneMQ.addEventListener("change", (e) => { if (!e.matches) legendBox.open = true; });   // desktop: always open
  legendBox.append(el("summary", "ex-legend-box__summary mono", "How to read the Galaxy · legend"), legend);
  // Mobile Galaxy only (CSS): searchable label selector, synchronised with the selected node.
  const picker = el("div", "gx-picker");
  const pickInput = el("input", "input input--sm");
  pickInput.type = "search";
  pickInput.placeholder = "Find a label…";
  pickInput.autocomplete = "off";
  pickInput.setAttribute("list", "gx-pick-list");
  pickInput.setAttribute("aria-label", "Find and select a label");
  const pickList = el("datalist");
  pickList.id = "gx-pick-list";
  const allTokens = Object.values(ex.groups).flat().sort((a, b) => a.localeCompare(b));
  allTokens.forEach((t) => { const o = el("option"); o.value = t; pickList.append(o); });
  const pickClear = el("button", "btn btn--ghost btn--sm", "Clear");
  pickClear.type = "button";
  const resolveToken = (v) => {
    const q = v.trim();
    if (!q) return null;
    const exact = allTokens.find((t) => t === q);
    if (exact) return exact;
    const ci = allTokens.filter((t) => t.toLowerCase() === q.toLowerCase());
    return ci.length === 1 ? ci[0] : null;           // e.g. "free to play" is ambiguous (genre vs tag)
  };
  const pick = () => {
    const tok = resolveToken(pickInput.value);
    if (tok && tok !== state.selected) { state.selected = tok; galaxy.select(tok); }
  };
  pickInput.addEventListener("change", pick);
  pickInput.addEventListener("input", pick);
  pickClear.addEventListener("click", () => { pickInput.value = ""; state.selected = null; galaxy.select(null); });
  picker.append(pickInput, pickList, pickClear);
  stage.append(stageBar, picker, galaxyHost, readout, tableHost, legendBox);
  const panel = el("aside", "panel ex-panel");
  panel.setAttribute("aria-live", "polite");
  panel.setAttribute("aria-label", "Details for the highlighted label");
  main.append(stage, panel);

  vGal.addEventListener("click", () => { state.view = "galaxy"; syncControls(); });
  vTab.addEventListener("click", () => { state.view = "table"; syncControls(); renderTable(); });

  // ------------------------------------------------------------------ conventional charts
  const charts = el("div", "ex-charts");
  const mk = (title, badgeCls, badgeText, note, wide) => {
    const a = el("article", `panel chart-panel${wide ? " chart-panel--wide" : ""}`);
    const h = el("header", "chart-head");
    const t = el("h2", "chart-title", title);
    h.append(badge(badgeCls, badgeText), t);
    const c = el("div", "chart");
    a.append(h, c);
    if (note) a.append(el("p", "chart-note", note));
    charts.append(a);
    return { a, c, h, t };
  };
  const cYear = mk("Release years: games and Popular share", "badge--hist", "Historical data · filtered by price",
    "Bars: games released each year (right axis). Line: share rated Popular (left axis); years with fewer than 30 games are left out of the line. " +
    "Possible explanation (not tested): keeping only games with ≥ 30 reviews may favour recent games that already did well.");
  const cPrice = mk("Stored-price groups", "badge--hist", "Historical data · filtered by year",
    "Bars: all games. Diamonds: the highlighted label (hollow = fewer than 30 games). Stored price at collection time, not necessarily launch price.");
  const cRank = mk("Labels ranked by Popular share", "badge--hist", "Historical data · filtered",
    "Dot = share of games with the label rated Popular; line = 95% Wilson interval (uncertainty of the historical share given the number of games, not a prediction interval). Click a label to highlight it.", true);
  const rankToggle = el("button", "btn btn--ghost btn--sm", "Show all 60");
  rankToggle.type = "button";
  rankToggle.addEventListener("click", () => { state.showAllRanks = !state.showAllRanks; renderCharts(); });
  cRank.h.append(rankToggle);

  root.append(bar, summary, main, charts);

  // ------------------------------------------------------------------ galaxy
  const galaxy = createGalaxy(galaxyHost, {
    explorer: ex, importance: boot.feature_importance,
    onFocus: (t) => { state.focus = t; renderPanel(); renderReadout(); renderCharts(); },
    onSelect: (t) => { state.selected = t; },
  });

  // ------------------------------------------------------------------ rendering
  function syncControls() {
    const allP = state.filters.prices.size === ex.price_buckets.length;
    chipAll.setAttribute("aria-pressed", String(allP));
    priceBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(!allP && state.filters.prices.has(i))));
    groupBtns.forEach(([g, b]) => b.setAttribute("aria-pressed", String(state.groupFocus === g)));
    layerBtns.forEach(([k, b]) => b.setAttribute("aria-pressed", String(state.layers[k])));
    vGal.setAttribute("aria-pressed", String(state.view === "galaxy"));
    vTab.setAttribute("aria-pressed", String(state.view === "table"));
    galaxyHost.hidden = state.view !== "galaxy";
    readout.hidden = state.view !== "galaxy";
    picker.hidden = state.view !== "galaxy";
    tableHost.hidden = state.view !== "table";
  }

  function filterText() {
    const allP = state.filters.prices.size === ex.price_buckets.length;
    const p = allP ? "all prices" : [...state.filters.prices].sort().map((i) => fmtBucket(ex.price_buckets[i])).join(", ");
    const allY = state.filters.yearFrom === 0 && state.filters.yearTo === ex.years.length - 1;
    const y = allY ? "all release years" : `${yearLabel(state.filters.yearFrom)}–${yearLabel(state.filters.yearTo)}`;
    return `${p} · ${y}`;
  }

  function refresh() {
    stats = computeStats(ex, state.filters);
    syncControls();
    const o = stats.overall;
    const [lo, hi] = wilson(o.pop, o.n);
    summary.replaceChildren(badge("badge--filtered", "Filtered"),
      el("span", null, o.n
        ? ` ${fmtInt(o.n)} games (${filterText()}) · ${fmtPct(o.share)} rated Popular (95% interval ${fmtPct(lo, 1)}–${fmtPct(hi, 1)})`
        : ` No games match these filters (${filterText()}). Widen the price or year range.`));
    galaxy.update(stats, { links: linksFor(ex, state.minLift), layers: state.layers, groupFocus: state.groupFocus });
    renderLegend();
    renderPanel();
    renderReadout();
    renderCharts();
    if (state.view === "table") renderTable();
  }

  function renderReadout() {
    if (document.activeElement !== pickInput) pickInput.value = state.selected ?? "";
    readout.replaceChildren();
    const t = state.focus, o = stats.overall;
    if (!t) {
      readout.append(el("p", "gx-readout__hint", "Tap a spoke to see its numbers. Tap again to unpin."),
        el("p", "gx-readout__meta mono", `${fmtInt(o.n)} games in filter · ${o.n ? fmtPct(o.share) : "—"} Popular`));
      return;
    }
    const l = stats.labels[t];
    const head = el("div", "gx-readout__head");
    head.append(el("span", "gx-readout__name", t),
      el("span", "gx-readout__group mono", `${GROUP_SHORT[l.group] ?? l.group}${state.selected === t ? " · pinned" : ""}`));
    const nums = el("div", "gx-readout__nums");
    const share = el("span", "gx-readout__share", l.n ? fmtPct(l.share) : "—");
    share.style.setProperty("color", l.lowSample || l.share == null ? "var(--text-faint)" : divergeColor(l.diff));
    const detail = el("span", "gx-readout__detail",
      l.n ? `rated Popular · 95% interval ${fmtPct(l.lo, 1)}–${fmtPct(l.hi, 1)}` : "no games in this filter");
    nums.append(share, detail);
    const meta = el("p", "gx-readout__meta mono",
      `${fmtInt(l.n)} games · ${l.diff == null ? "—" : fmtPP(l.diff)} vs average${l.lowSample ? " · low sample" : ""}`);
    readout.append(head, nums, meta);
  }

  function renderLegend() {
    legend.replaceChildren();
    const grad = el("div", "lg-item lg-item--wide");
    const scale = el("div", "lg-gradient");
    scale.style.setProperty("--grad", `linear-gradient(90deg, ${STOPS.map(([x, c]) => `${c} ${((x + LIMIT) / (2 * LIMIT)) * 100}%`).join(", ")})`);
    const ticks = el("div", "lg-ticks mono");
    ticks.append(el("span", null, `−${LIMIT * 100} pp`), el("span", null, "average"), el("span", null, `+${LIMIT * 100} pp`));
    grad.append(el("span", "lg-title", "Colour: Popular share vs the filtered average"), scale, ticks);
    const nLinks = linksFor(ex, state.minLift).length;
    const groups = [
      ["lg-group--filtered", "Filtered", "follows the price & year filters", [
        ["lg-node", "Node size", "games with the label"],
        ["lg-rays", "Rays", "one per release year 2005→2025, clockwise; length = games that year"],
        ["lg-low", "Grey dashed", `fewer than ${MIN_N} games: share not shown`],
      ]],
      ["lg-group--unfiltered", "Unfiltered", "all 37,826 games", [
        ["lg-links", "Curves", `${nLinks} label pairs found together more often than chance (lift ≥ ${state.minLift}); dashed < ${ex.thresholds.link_low_sample_n} shared games`],
      ]],
      ["lg-group--model", "Model reliance", "the frozen model, not the data", [
        ["lg-model", "Outer ticks", "impurity importance of each label"],
      ]],
      ["lg-group--deco", "Decorative", "no data", [
        ["lg-deco", "Particles & glow", "visual atmosphere only"],
      ]],
    ];
    const cols = groups.map(([cls, title, sub, rows]) => {
      const g = el("div", `lg-group ${cls}`);
      const h = el("p", "lg-group__head mono");
      h.append(el("span", null, title), el("span", "lg-group__sub", sub));
      g.append(h, ...rows.map(([k, name, text]) => {
        const it = el("div", "lg-item");
        const txt = el("span");
        txt.append(el("strong", null, `${name}: `), document.createTextNode(text));
        it.append(el("i", `lg-key ${k}`), txt);
        return it;
      }));
      return g;
    });
    const scaleNote = el("p", "lg-scale",
      "Ray length uses a power scale (exponent 0.4): short rays are stretched so small years stay visible, so lengths are not proportional to counts. " +
      "Read counts from the labelled rings (10 · 100 · 1,000 games) or hover a label.");
    legend.append(grad, ...cols, scaleNote);
  }

  function statBlock(value, label, sub) {
    const s = el("div", "px-stat");
    s.append(el("span", "px-stat__value", value), el("span", "px-stat__label mono", label));
    if (sub) s.append(el("span", "px-stat__sub", sub));
    return s;
  }

  function renderPanel() {
    panel.replaceChildren();
    const t = state.focus;
    const o = stats.overall;
    if (!t) {
      panel.append(el("p", "px-kicker mono", "How to read the Galaxy"),
        el("h3", "px-title", "Each spoke is one label"));
      const p = el("p", "px-text",
        "60 genres, store features and tags used by the model sit on the ring. From each, a fan of fine rays shows release years 2005→2025: " +
        "longer = more games that year, warmer = more often rated Popular than average. Inner curves join labels that tend to appear on the same games.");
      const tip = el("p", "px-text px-text--muted", "Hover or focus a label to see its numbers; click to pin. Arrow keys move around the ring.");
      const stats3 = el("div", "px-stats");
      stats3.append(statBlock(fmtInt(o.n), "Games in filter"), statBlock(o.n ? fmtPct(o.share) : "—", "Rated Popular"),
        statBlock(String(Object.values(stats.labels).filter((l) => l.lowSample).length), `Labels < ${MIN_N} games`));
      const cav = el("p", "px-caveat",
        `Games carry several labels each (median ${ex.labels_per_game.median}), so label counts overlap and do not add up to the number of games. ` +
        "Shares describe past games and are not causal. No individual games are shown.");
      panel.append(p, stats3, tip, cav);
      return;
    }
    const l = stats.labels[t];
    const head = el("div", "px-head");
    head.append(el("p", "px-kicker mono", `${GROUP_SHORT[l.group] ?? l.group}${state.selected === t ? " · pinned" : ""}`), el("h3", "px-title", t));
    const heroStat = el("div", "px-hero");
    const share = el("div", "px-hero__main");
    const sv = el("span", "px-hero__value", l.n ? fmtPct(l.share) : "—");
    sv.style.setProperty("color", l.lowSample || l.share == null ? "var(--text-faint)" : divergeColor(l.diff));
    share.append(sv, el("span", "px-hero__label mono", "rated Popular"),
      el("span", "px-hero__ci", l.n ? `95% interval ${fmtPct(l.lo, 1)}–${fmtPct(l.hi, 1)}` : "no games in this filter"));
    const side = el("div", "px-hero__side");
    const dv = el("span", "px-hero__diff", l.diff == null ? "—" : fmtPP(l.diff));
    dv.style.setProperty("color", l.lowSample || l.diff == null ? "var(--text-faint)" : divergeColor(l.diff));
    side.append(dv, el("span", "px-hero__label mono", `vs average ${o.n ? fmtPct(o.share) : "—"}`),
      el("span", "px-hero__games", `${fmtInt(l.n)} games`), el("span", "px-hero__label mono", o.n ? `${fmtPct(l.n / o.n)} of filter` : ""));
    heroStat.append(share, side);
    panel.append(head, heroStat, badge("badge--filtered", `Filtered · ${filterText()}`));
    if (l.lowSample) panel.append(el("p", "notice notice--warn px-warn", `Low sample: only ${l.n} games in this filter, so the share is unreliable.`));

    const sparkWrap = el("div", "px-block");
    sparkWrap.append(el("p", "px-sub mono", "Popular share by release year"));
    const spark = el("div", "px-spark");
    sparkWrap.append(spark);
    panel.append(sparkWrap);
    requestAnimationFrame(() => renderSpark(spark, ex, l.years, o.share));

    const partners = topPartners(ex, t, 5);
    const pw = el("div", "px-block");
    const ph = el("div", "px-subhead");
    ph.append(el("p", "px-sub mono", "Often found together with"), badge("badge--unfiltered", "Unfiltered · all games"));
    pw.append(ph);
    if (!partners.length) pw.append(el("p", "px-text px-text--muted", "No label pair reaches lift ≥ 1.5 with at least 30 shared games."));
    const ul = el("ul", "px-partners");
    partners.forEach((p) => {
      const li = el("li");
      const btn = el("button", "px-partner", p.other);
      btn.type = "button";
      btn.addEventListener("click", () => galaxy.select(p.other));
      li.append(btn, el("span", "mono", `×${p.lift.toFixed(1)}`), el("span", "mono", `${fmtInt(p.n)} games${p.low_sample ? " · low" : ""}`),
        el("span", "mono", `${fmtPct(p.popular_share)} pop.`));
      ul.append(li);
    });
    pw.append(ul, el("p", "px-foot", "Lift = how many times more often the two labels appear together than if they were independent."));
    panel.append(pw);

    const r = ranks[t];
    if (r) {
      const mw = el("div", "px-block px-model");
      const mh = el("div", "px-subhead");
      mh.append(el("p", "px-sub mono", "Model reliance"), badge("badge--sens", "Model reliance"));
      mw.append(mh, el("p", "px-text", `Rank ${r.rank} of ${r.of} labels by impurity importance (${r.importance.toFixed(4)}). ` +
        "Shows what the frozen model relies on, not what causes reception."));
      panel.append(mw);
    }
  }

  function renderCharts() {
    const focusL = state.focus ? stats.labels[state.focus] : null;
    const yearsAll = ex.cube.__all__.n.map((row, y) => {
      let n = 0, pop = 0;
      for (const p of state.filters.prices) { n += row[p]; pop += ex.cube.__all__.pop[y][p]; }
      return { n, pop, share: n ? pop / n : null, inRange: y >= state.filters.yearFrom && y <= state.filters.yearTo };
    });
    renderYearTrend(cYear.c, ex, yearsAll, focusL ? focusL.years : null, state.focus);
    const pricesAll = ex.price_buckets.map((_, p) => {
      let n = 0, pop = 0;
      for (let y = state.filters.yearFrom; y <= state.filters.yearTo; y++) { n += ex.cube.__all__.n[y][p]; pop += ex.cube.__all__.pop[y][p]; }
      return { n, pop, share: n ? pop / n : null, inFilter: state.filters.prices.has(p) };
    });
    renderPriceGroups(cPrice.c, ex, pricesAll, focusL ? focusL.prices : null, state.focus);
    const ranked = Object.values(stats.labels).filter((l) => l.n > 0).sort((a, b) => b.share - a.share);
    const subset = !state.showAllRanks && ranked.length > 24;
    const rows = subset ? [...ranked.slice(0, 12), ...ranked.slice(-12)] : ranked;
    const total = Object.keys(stats.labels).length;
    cRank.t.textContent = !ranked.length ? "Labels ranked by Popular share"
      : subset ? `Top 12 and bottom 12 of ${ranked.length} labels by Popular share`
        : `${ranked.length === total ? "All" : ranked.length + " of"} ${total} labels ranked by Popular share`;
    rankToggle.hidden = ranked.length <= 24;
    rankToggle.textContent = state.showAllRanks ? "Show top & bottom 12" : `Show all ${ranked.length}`;
    if (!ranked.length || !stats.overall.n) {
      cRank.c.replaceChildren(el("p", "chart-empty", "No games match these filters."));
    } else {
      renderRanking(cRank.c, rows, stats.overall.share, { focus: state.focus, onPick: (tok) => galaxy.select(tok) });
    }
  }

  function renderTable() {
    const cols = [["token", "Label"], ["group", "Group"], ["n", "Games"], ["share", "Popular"], ["ci", "95% interval"],
      ["diff", "vs average"], ["rank", "Model reliance rank"]];
    const rows = Object.values(stats.labels).map((l) => ({ ...l, rank: ranks[l.token]?.rank ?? null }));
    const { key, dir } = state.sort;
    const val = (r) => (key === "ci" ? r.lo : r[key]);
    rows.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null) return 1; if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
    const table = el("table", "m-table ex-tablegrid");
    const cap = el("caption", "visually-hidden", "Label statistics under the current filters");
    const thead = el("thead"), tr = el("tr");
    cols.forEach(([k, name]) => {
      const th = el("th", "mono");
      th.setAttribute("scope", "col");
      th.setAttribute("aria-sort", key === k ? (dir > 0 ? "ascending" : "descending") : "none");
      const b = el("button", "th-sort", `${name}${key === k ? (dir > 0 ? " ↑" : " ↓") : ""}`);
      b.type = "button";
      b.addEventListener("click", () => { state.sort = { key: k, dir: key === k ? -dir : k === "token" || k === "group" ? 1 : -1 }; renderTable(); });
      th.append(b);
      tr.append(th);
    });
    thead.append(tr);
    const tb = el("tbody");
    rows.forEach((r) => {
      const row = el("tr", r.lowSample ? "is-base" : "");
      const name = el("th"); name.setAttribute("scope", "row");
      const b = el("button", "px-partner", r.token); b.type = "button";
      b.addEventListener("click", () => { state.view = "galaxy"; syncControls(); galaxy.select(r.token); });
      name.append(b);
      row.append(name, el("td", null, GROUP_SHORT[r.group] ?? r.group), el("td", "mono", fmtInt(r.n)),
        el("td", "mono", r.n ? fmtPct(r.share, 1) : "—"),
        el("td", "mono", r.n ? `${fmtPct(r.lo, 1)}–${fmtPct(r.hi, 1)}` : "—"),
        el("td", "mono", r.lowSample ? `low sample (< ${MIN_N})` : fmtPP(r.diff)),
        el("td", "mono", r.rank ? `${r.rank} / 60` : "—"));
      tb.append(row);
    });
    table.append(cap, thead, tb);
    tableHost.replaceChildren(table);
  }

  // first render (+ re-render charts on width changes)
  refresh();
  let lastW = root.clientWidth, timer;
  new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - lastW) < 4) return;
    lastW = root.clientWidth;
    clearTimeout(timer);
    timer = setTimeout(() => { renderCharts(); if (state.focus) renderPanel(); }, 150);
  }).observe(root);
}
