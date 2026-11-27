// Conventional, precise companions to the Game Galaxy. All values come from explorer_stats.json
// via aggregate.js (sums of game counts and Popular counts under the current filters).
import { divergeColor, LOW_SAMPLE } from "../explorer/colors.js";
import { MIN_N } from "../explorer/aggregate.js";
import { showTip, hideTip } from "../tooltip.js";
import { fmtInt, fmtPct, fmtBucket } from "../format.js";
import { duration } from "../motion.js";

const d3 = window.d3;

function svgFor(el, W, H, label) {
  el.replaceChildren();
  return d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img").attr("aria-label", label);
}

/** Release-year trend: game counts (bars) and Popular share (line) for all games in the price filter,
 *  plus the focused label's share when one is selected. Years outside the year filter are dimmed. */
export function renderYearTrend(el, explorer, allYears, labelYears, labelName) {
  const W = Math.max(el.clientWidth, 240), H = 250, m = { t: 20, r: 44, b: 28, l: 40 };
  const idx = explorer.years.map((y, i) => i).filter((i) => typeof explorer.years[i] === "number");
  const rows = idx.map((i) => ({ year: explorer.years[i], all: allYears[i], lab: labelYears ? labelYears[i] : null }));
  const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([m.l, W - m.r]).padding(0.25);
  const yN = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.all.n) || 1]).nice().range([H - m.b, m.t]);
  const yS = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const svg = svgFor(el, W, H, `Release years 2005 to 2025: games per year and share rated Popular${labelName ? `, with ${labelName}` : ""}.`);

  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(yS).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("class", (d) => `yt-bar${d.all.inRange ? "" : " is-out"}`)
    .attr("x", (d) => x(d.year)).attr("width", x.bandwidth())
    .attr("y", (d) => yN(d.all.n)).attr("height", (d) => yN(0) - yN(d.all.n))
    .on("mousemove", (ev, d) => showTip(ev, [[String(d.year)], [`${fmtInt(d.all.n)} games · ${fmtPct(d.all.share)} Popular`],
      ...(d.lab ? [[`${labelName}: ${fmtInt(d.lab.n)} games · ${d.lab.n ? fmtPct(d.lab.share) : "—"} Popular${d.lab.n < MIN_N ? " (low sample)" : ""}`, true]] : []),
      ...(d.all.inRange ? [] : [["Outside the year filter", true]])]))
    .on("mouseleave", hideTip);

  const line = (key) => d3.line().defined((d) => d[key] && d[key].n >= MIN_N)
    .x((d) => x(d.year) + x.bandwidth() / 2).y((d) => yS(d[key].share)).curve(d3.curveMonotoneX);
  svg.append("path").datum(rows).attr("class", "yt-line").attr("d", line("all"));
  if (labelYears) {
    const p = svg.append("path").datum(rows).attr("class", "yt-line is-label").attr("d", line("lab"));
    const len = p.node().getTotalLength?.() ?? 0;
    const t = duration(600);
    if (t && len) p.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len).transition().duration(t).attr("stroke-dashoffset", 0);
    svg.append("g").selectAll("circle").data(rows.filter((r) => r.lab && r.lab.n > 0)).join("circle")
      .attr("class", (d) => `yt-dot${d.lab.n < MIN_N ? " is-low" : ""}`)
      .attr("cx", (d) => x(d.year) + x.bandwidth() / 2).attr("cy", (d) => yS(d.lab.share)).attr("r", 2.6);
  }
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(rows.map((r) => r.year).filter((y) => y % (W < 560 ? 5 : 2) === 1 || y === 2025)).tickSize(0).tickPadding(8))
    .call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(yS).ticks(4).tickFormat(d3.format(".0%")).tickSizeOuter(0));
  svg.append("g").attr("class", "axis axis--faint").attr("transform", `translate(${W - m.r},0)`)
    .call(d3.axisRight(yN).ticks(4).tickFormat(d3.format("~s")).tickSizeOuter(0));
}

/** Popular share by stored-price group (within the year filter), all games vs focused label. */
export function renderPriceGroups(el, explorer, allPrices, labelPrices, labelName) {
  const W = Math.max(el.clientWidth, 240), H = 220, m = { t: 22, r: 8, b: 28, l: 8 };
  const rows = explorer.price_buckets.map((b, i) => ({ b, all: allPrices[i], lab: labelPrices ? labelPrices[i] : null }));
  const x = d3.scaleBand().domain(rows.map((r) => r.b)).range([m.l, W - m.r]).padding(0.34);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const svg = svgFor(el, W, H, "Share rated Popular by stored-price group: " +
    rows.map((r) => `${fmtBucket(r.b)} ${fmtPct(r.all.share)} of ${fmtInt(r.all.n)} games`).join("; "));
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("class", (d) => `bar${d.all.inFilter ? "" : " is-out"}`)
    .attr("x", (d) => x(d.b)).attr("width", x.bandwidth())
    .attr("y", (d) => y(d.all.share ?? 0)).attr("height", (d) => y(0) - y(d.all.share ?? 0))
    .on("mousemove", (ev, d) => showTip(ev, [[fmtBucket(d.b)], [`All games: ${fmtPct(d.all.share)} of ${fmtInt(d.all.n)}`],
      ...(d.lab ? [[`${labelName}: ${d.lab.n ? fmtPct(d.lab.share) : "—"} of ${fmtInt(d.lab.n)}${d.lab.n < MIN_N ? " (low sample)" : ""}`, true]] : [])]))
    .on("mouseleave", hideTip);
  // Labels sit inside the top of each bar so they never collide with the highlighted label's diamonds.
  svg.append("g").selectAll("text").data(rows.filter((r) => r.all.n)).join("text").attr("class", "bar-label bar-label--in mono")
    .attr("x", (d) => x(d.b) + x.bandwidth() / 2).attr("y", (d) => y(d.all.share) + 16).attr("text-anchor", "middle")
    .text((d) => fmtPct(d.all.share));
  if (labelPrices) {
    svg.append("g").selectAll("path").data(rows.filter((r) => r.lab.n > 0)).join("path")
      .attr("class", (d) => `pg-mark${d.lab.n < MIN_N ? " is-low" : ""}`)
      .attr("d", d3.symbol(d3.symbolDiamond, 70)())
      .attr("transform", (d) => `translate(${x(d.b) + x.bandwidth() / 2},${y(d.lab.share)})`);
  }
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickFormat(fmtBucket).tickSize(0).tickPadding(8)).call((g) => g.select(".domain").remove());
}

/** Label ranking: Popular share with 95% Wilson interval, sorted; vertical line = filtered average. */
export function renderRanking(el, rows, overallShare, { onPick, focus } = {}) {
  const W = Math.max(el.clientWidth, 240), rowH = 22, m = { t: 24, r: 86, b: 28, l: Math.min(200, W * 0.42) };
  const H = m.t + m.b + rows.length * rowH;
  const lo = Math.min(...rows.map((r) => r.lo ?? 1), overallShare) - 0.03;
  const hi = Math.max(...rows.map((r) => r.hi ?? 0), overallShare) + 0.03;
  const x = d3.scaleLinear().domain([Math.max(0, lo), Math.min(1, hi)]).range([m.l, W - m.r]);
  const svg = svgFor(el, W, H, `Labels ranked by share rated Popular, with 95% intervals. Average ${fmtPct(overallShare)}.`);
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(5).tickSize(-(H - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(".0%")).tickSizeOuter(0));
  svg.append("line").attr("class", "avg-line").attr("x1", x(overallShare)).attr("x2", x(overallShare)).attr("y1", m.t - 6).attr("y2", H - m.b);
  svg.append("text").attr("class", "avg-label mono").attr("x", x(overallShare)).attr("y", m.t - 10).attr("text-anchor", "middle")
    .text(`AVERAGE ${fmtPct(overallShare)}`);
  rows.forEach((r, i) => {
    const y = m.t + i * rowH + rowH / 2;
    const col = r.lowSample || r.share == null ? LOW_SAMPLE : divergeColor(r.diff);
    const g = svg.append("g").attr("class", `rk-row${r.token === focus ? " is-focus" : ""}`).style("cursor", "pointer")
      .on("click", () => onPick?.(r.token))
      .on("mousemove", (ev) => showTip(ev, [[`${r.token} · ${r.group}`], [`${fmtPct(r.share, 1)} Popular of ${fmtInt(r.n)} games`],
        [`95% interval ${fmtPct(r.lo, 1)}–${fmtPct(r.hi, 1)}${r.lowSample ? " · low sample" : ""}`, true]]))
      .on("mouseleave", hideTip);
    g.append("rect").attr("class", "rk-hit").attr("x", 0).attr("y", y - rowH / 2).attr("width", W).attr("height", rowH);
    g.append("text").attr("class", "rk-name").attr("x", m.l - 10).attr("y", y + 4).attr("text-anchor", "end").text(r.token);
    if (r.share != null) {
      g.append("line").attr("class", "rk-ci").attr("x1", x(r.lo)).attr("x2", x(r.hi)).attr("y1", y).attr("y2", y).attr("stroke", col);
      g.append("circle").attr("class", "rk-dot").attr("cx", x(r.share)).attr("cy", y).attr("r", 3.6).attr("fill", col);
      g.append("text").attr("class", "rk-val mono").attr("x", x(r.hi) + 8).attr("y", y + 4).text(`${fmtPct(r.share)} · ${fmtInt(r.n)}`);
    }
  });
}

/** Small multiples for the info panel: share by year (sparkline) and by price group. */
export function renderSpark(el, explorer, years, ref) {
  const W = Math.max(el.clientWidth, 220), H = 64, m = { t: 6, r: 4, b: 14, l: 4 };
  const idx = explorer.years.map((y, i) => i).filter((i) => typeof explorer.years[i] === "number");
  const rows = idx.map((i) => ({ year: explorer.years[i], ...years[i] }));
  const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([m.l, W - m.r]).padding(0.2);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const svg = svgFor(el, W, H, "Popular share of this label by release year.");
  svg.append("line").attr("class", "avg-line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(ref)).attr("y2", y(ref));
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", (d) => x(d.year)).attr("width", x.bandwidth())
    .attr("y", (d) => (d.n ? y(d.share) : y(0))).attr("height", (d) => (d.n ? y(0) - y(d.share) : 0))
    .attr("fill", (d) => (d.n < MIN_N ? LOW_SAMPLE : divergeColor(d.share - ref)))
    .attr("fill-opacity", (d) => (!d.inRange ? 0.15 : d.n < MIN_N ? 0.5 : 0.9))
    .on("mousemove", (ev, d) => showTip(ev, [[String(d.year)], [`${fmtInt(d.n)} games · ${d.n ? fmtPct(d.share) : "—"} Popular${d.n < MIN_N ? " (low sample)" : ""}`]]))
    .on("mouseleave", hideTip);
  svg.append("text").attr("class", "spark-axis mono").attr("x", m.l).attr("y", H - 2).text(String(rows[0].year));
  svg.append("text").attr("class", "spark-axis mono").attr("x", W - m.r).attr("y", H - 2).attr("text-anchor", "end").text(String(rows.at(-1).year));
}
