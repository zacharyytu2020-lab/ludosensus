// Charts for the Model & Methodology section. Every value plotted is passed in from
// model_info.json, evaluation_extras.json or feature_importance.json.
import { duration } from "../motion.js";
import { showTip, hideTip } from "../tooltip.js";
import { fmtInt, fmtPct } from "../format.js";

const d3 = window.d3;
const f3 = d3 ? d3.format(".3f") : (v) => v.toFixed(3);

function svgFor(el, W, H, label) {
  el.replaceChildren();
  return d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img").attr("aria-label", label);
}

/** Data funnel: raw rows -> cleaned -> train / test (widths proportional to rows). */
export function renderFunnel(el, info) {
  const W = Math.max(el.clientWidth, 240), H = 150;
  const steps = [
    { name: "RAW ROWS", n: info.raw_rows, note: `Kaggle dataset v${info.dataset_version}` },
    { name: "CLEANED", n: info.cleaned_rows, note: `≥ ${info.minimum_reviews} reviews, valid price & date` },
  ];
  const x = d3.scaleLinear().domain([0, info.raw_rows]).range([0, W]);
  const svg = svgFor(el, W, H, `Data funnel: ${fmtInt(info.raw_rows)} raw rows, ${fmtInt(info.cleaned_rows)} after cleaning, ` +
    `${fmtInt(info.training_rows)} training and ${fmtInt(info.testing_rows)} test games.`);
  const t = duration(700);
  steps.forEach((s, i) => {
    const y = i * 44;
    svg.append("rect").attr("class", "funnel-track").attr("x", 0).attr("y", y + 16).attr("width", W).attr("height", 10);
    svg.append("rect").attr("class", i ? "funnel-bar is-strong" : "funnel-bar").attr("x", 0).attr("y", y + 16)
      .attr("height", 10).attr("width", t ? 0 : x(s.n)).transition().duration(t).attr("width", x(s.n));
    svg.append("text").attr("class", "funnel-label mono").attr("x", 0).attr("y", y + 10).text(`${s.name} · ${fmtInt(s.n)}`);
    svg.append("text").attr("class", "funnel-note").attr("x", W).attr("y", y + 10).attr("text-anchor", "end").text(s.note);
  });
  const y = 2 * 44, tw = x(info.training_rows), sw = x(info.testing_rows);
  svg.append("rect").attr("class", "funnel-bar is-train").attr("x", 0).attr("y", y + 16).attr("height", 10).attr("width", tw);
  svg.append("rect").attr("class", "funnel-bar is-test").attr("x", tw + 2).attr("y", y + 16).attr("height", 10).attr("width", sw);
  svg.append("text").attr("class", "funnel-label mono").attr("x", 0).attr("y", y + 10)
    .text(`TRAIN · ${fmtInt(info.training_rows)}   TEST · ${fmtInt(info.testing_rows)}`);
  svg.append("text").attr("class", "funnel-note").attr("x", W).attr("y", y + 10).attr("text-anchor", "end")
    .text(`stratified 80/20 split, seed ${info.random_seed}`);
}

/** Cross-validation: F1 mean ± std per model (dot + whisker), sorted. */
export function renderCvDots(el, cv, bestKey) {
  const rows = Object.entries(cv).map(([name, m]) => ({ name, ...m })).sort((a, b) => b.F1 - a.F1);
  const W = Math.max(el.clientWidth, 240), rowH = 40, m = { t: 8, r: 56, b: 30, l: 150 };
  const H = m.t + m.b + rows.length * rowH;
  const x = d3.scaleLinear().domain([0.4, 0.8]).range([m.l, W - m.r]);
  const svg = svgFor(el, W, H, "Cross-validation F1 by model: " + rows.map((r) => `${r.name} ${f3(r.F1)} ± ${f3(r["F1 std"])}`).join("; "));
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickSize(-(H - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format(".2f")).tickSizeOuter(0));
  rows.forEach((r, i) => {
    const y = m.t + i * rowH + rowH / 2;
    const cls = r.name.startsWith("Dummy") ? "is-base" : r.name === bestKey ? "is-best" : "";
    const g = svg.append("g").attr("class", `cv-row ${cls}`)
      .on("mousemove", (ev) => showTip(ev, [[r.name], [`F1 ${f3(r.F1)} ± ${f3(r["F1 std"])} (5 folds)`],
        [`Precision ${f3(r.Precision)} · Recall ${f3(r.Recall)} · Accuracy ${f3(r.Accuracy)}`, true]]))
      .on("mouseleave", hideTip);
    g.append("text").attr("class", "cv-name").attr("x", m.l - 14).attr("y", y + 4).attr("text-anchor", "end").text(r.name);
    g.append("line").attr("class", "cv-whisker").attr("x1", x(r.F1 - r["F1 std"])).attr("x2", x(r.F1 + r["F1 std"])).attr("y1", y).attr("y2", y);
    g.append("line").attr("class", "cv-stem").attr("x1", m.l).attr("x2", x(r.F1)).attr("y1", y).attr("y2", y);
    g.append("circle").attr("class", "cv-dot").attr("cx", x(r.F1)).attr("cy", y).attr("r", 5.5);
    g.append("text").attr("class", "cv-val mono").attr("x", x(r.F1 + r["F1 std"]) + 10).attr("y", y + 4).text(f3(r.F1));
  });
}

/** Radar of four CV metrics for each model (echoes the radar in design reference 06). */
export function renderMetricRadar(el, cv) {
  const metrics = ["F1", "Precision", "Recall", "Accuracy"];
  const names = Object.keys(cv);
  const S = 300, R = 100, C = S / 2;
  const r = d3.scaleLinear().domain([0.4, 0.8]).range([0, R]).clamp(true);
  const ang = (i) => (i / metrics.length) * 2 * Math.PI - Math.PI / 2;
  const svg = svgFor(el, S + 40, S, "Radar of cross-validation metrics per model (axes from 0.40 to 0.80).");
  const g = svg.append("g").attr("transform", `translate(${C + 20},${C})`);
  [0.5, 0.6, 0.7, 0.8].forEach((v) => g.append("circle").attr("class", "radar-ring").attr("r", r(v)));
  metrics.forEach((mt, i) => {
    g.append("line").attr("class", "radar-spoke").attr("x2", Math.cos(ang(i)) * R).attr("y2", Math.sin(ang(i)) * R);
    const lx = Math.cos(ang(i)) * (R + 18), ly = Math.sin(ang(i)) * (R + 18);
    g.append("text").attr("class", "radar-label mono").attr("x", lx).attr("y", ly + 4)
      .attr("text-anchor", Math.abs(lx) < 5 ? "middle" : lx > 0 ? "start" : "end").text(mt.toUpperCase());
  });
  const line = d3.line().curve(d3.curveLinearClosed);
  names.forEach((n, k) => {
    const pts = metrics.map((mt, i) => [Math.cos(ang(i)) * r(cv[n][mt]), Math.sin(ang(i)) * r(cv[n][mt])]);
    g.append("path").attr("class", `mradar mradar-${k}${n.startsWith("Dummy") ? " is-base" : ""}`).attr("d", line(pts))
      .on("mousemove", (ev) => showTip(ev, [[n], ...metrics.map((mt) => [`${mt} ${f3(cv[n][mt])}`, true])]))
      .on("mouseleave", hideTip);
  });
  [0.5, 0.8].forEach((v) => g.append("text").attr("class", "radar-val mono")
    .attr("x", -Math.SQRT1_2 * r(v) - 4).attr("y", -Math.SQRT1_2 * r(v) - 4).attr("text-anchor", "end").text(v.toFixed(2)));
  return names;
}

/** Hold-out test: tuned model vs Dummy for four metrics, with the F1 target marked. */
export function renderTestBars(el, test, tunedKey, baseKey, f1Target) {
  const metrics = ["F1", "Precision", "Recall", "Accuracy"];
  const W = Math.max(el.clientWidth, 240), H = 240, m = { t: 26, r: 8, b: 30, l: 36 };
  const x0 = d3.scaleBand().domain(metrics).range([m.l, W - m.r]).padding(0.28);
  const x1 = d3.scaleBand().domain([baseKey, tunedKey]).range([0, x0.bandwidth()]).padding(0.12);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const svg = svgFor(el, W, H, `Test-set scores. ${tunedKey}: ` + metrics.map((k) => `${k} ${f3(test[tunedKey][k])}`).join(", ") +
    `. Dummy: ` + metrics.map((k) => `${k} ${f3(test[baseKey][k])}`).join(", "));
  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".1f")).tickSizeOuter(0));
  const t = duration(700);
  metrics.forEach((mt) => {
    [baseKey, tunedKey].forEach((k) => {
      const v = test[k][mt];
      svg.append("rect").attr("class", `bar ${k === tunedKey ? "is-you" : ""}`)
        .attr("x", x0(mt) + x1(k)).attr("width", x1.bandwidth()).attr("y", y(0)).attr("height", 0)
        .on("mousemove", (ev) => showTip(ev, [[`${k}`], [`${mt} ${f3(v)} (test set)`]])).on("mouseleave", hideTip)
        .transition().duration(t).attr("y", y(v)).attr("height", y(0) - y(v));
      svg.append("text").attr("class", `bar-label mono ${k === tunedKey ? "is-you" : ""}`)
        .attr("x", x0(mt) + x1(k) + x1.bandwidth() / 2).attr("y", y(v) - 6).attr("text-anchor", "middle").text(v.toFixed(2));
    });
  });
  const fx0 = x0("F1") - 6, fx1 = x0("F1") + x0.bandwidth() + 6;
  svg.append("line").attr("class", "target-line").attr("x1", fx0).attr("x2", fx1).attr("y1", y(f1Target)).attr("y2", y(f1Target));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x0).tickSize(0).tickPadding(10)).call((g) => g.select(".domain").remove());
}

/** 2x2 confusion matrix with counts and the share of each actual class. */
export function renderConfusion(el, cm) {
  const cells = [
    { r: 0, c: 0, n: cm.true_positive, actual: "Popular", pred: "Popular", kind: "Correct" },
    { r: 0, c: 1, n: cm.false_negative, actual: "Popular", pred: "Not popular", kind: "Missed" },
    { r: 1, c: 0, n: cm.false_positive, actual: "Not popular", pred: "Popular", kind: "False alarm" },
    { r: 1, c: 1, n: cm.true_negative, actual: "Not popular", pred: "Not popular", kind: "Correct" },
  ];
  const rowTotal = [cm.true_positive + cm.false_negative, cm.false_positive + cm.true_negative];
  const S = Math.min(Math.max(el.clientWidth, 280), 420), m = { t: 34, l: 96 };
  const cs = (S - m.l) / 2, H = m.t + cs * 2 + 10;
  const total = rowTotal[0] + rowTotal[1];
  const svg = svgFor(el, S, H, `Confusion matrix on ${fmtInt(total)} test games. ` +
    cells.map((d) => `Actual ${d.actual}, predicted ${d.pred}: ${fmtInt(d.n)}`).join("; "));
  const op = d3.scaleLinear().domain([0, d3.max(cells, (d) => d.n)]).range([0.08, 0.85]);
  svg.append("text").attr("class", "cm-axis mono").attr("x", m.l + cs).attr("y", 12).attr("text-anchor", "middle").text("PREDICTED");
  ["Popular", "Not popular"].forEach((p, i) => svg.append("text").attr("class", "cm-head mono")
    .attr("x", m.l + cs * i + cs / 2).attr("y", m.t - 8).attr("text-anchor", "middle").text(p.toUpperCase()));
  ["Popular", "Not popular"].forEach((a, i) => svg.append("text").attr("class", "cm-head mono")
    .attr("x", m.l - 10).attr("y", m.t + cs * i + cs / 2 + 4).attr("text-anchor", "end").text(a.toUpperCase()));
  svg.append("text").attr("class", "cm-axis mono").attr("transform", `translate(12,${m.t + cs}) rotate(-90)`)
    .attr("text-anchor", "middle").text("ACTUAL");
  const g = svg.selectAll(".cm-cell").data(cells).join("g").attr("class", "cm-cell")
    .attr("transform", (d) => `translate(${m.l + d.c * cs},${m.t + d.r * cs})`)
    .on("mousemove", (ev, d) => showTip(ev, [[`${d.kind}`], [`Actual ${d.actual} → predicted ${d.pred}`],
      [`${fmtInt(d.n)} games · ${fmtPct(d.n / rowTotal[d.r])} of actual ${d.actual}`, true]]))
    .on("mouseleave", hideTip);
  g.append("rect").attr("width", cs - 3).attr("height", cs - 3)
    .attr("class", (d) => (d.r === d.c ? "cm-rect is-correct" : "cm-rect is-error")).attr("fill-opacity", (d) => op(d.n));
  g.append("text").attr("class", "cm-n").attr("x", cs / 2).attr("y", cs / 2).attr("text-anchor", "middle").text((d) => fmtInt(d.n));
  g.append("text").attr("class", "cm-pct mono").attr("x", cs / 2).attr("y", cs / 2 + 20).attr("text-anchor", "middle")
    .text((d) => `${fmtPct(d.n / rowTotal[d.r])} · ${d.kind.toUpperCase()}`);
}

/** Generic horizontal bars (feature importance, fairness). rows: [{name, value, err?, note?, cls?}] */
export function renderHBars(el, rows, { domain, format = f3, label, height = 26, left = 170, tip } = {}) {
  const W = Math.max(el.clientWidth, 240), m = { t: 6, r: 58, b: 26, l: Math.min(left, W * 0.45) };
  const H = m.t + m.b + rows.length * height;
  const x = d3.scaleLinear().domain(domain ?? [0, d3.max(rows, (r) => r.value + (r.err ?? 0))]).nice().range([m.l, W - m.r]);
  const svg = svgFor(el, W, H, label);
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickSize(-(H - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(format).tickSizeOuter(0));
  const t = duration(700);
  rows.forEach((r, i) => {
    const y = m.t + i * height;
    const g = svg.append("g").attr("class", `hbar ${r.cls ?? ""}`)
      .on("mousemove", (ev) => showTip(ev, tip ? tip(r) : [[r.name], [format(r.value)]])).on("mouseleave", hideTip);
    g.append("text").attr("class", "hbar-name").attr("x", m.l - 10).attr("y", y + height / 2 + 4).attr("text-anchor", "end").text(r.name);
    g.append("rect").attr("class", "hbar-rect").attr("x", m.l).attr("y", y + height * 0.25).attr("height", height * 0.5)
      .attr("width", t ? 0 : Math.max(0, x(r.value) - m.l)).transition().duration(t).delay(i * 25)
      .attr("width", Math.max(0, x(r.value) - m.l));
    if (r.err) g.append("line").attr("class", "cv-whisker").attr("x1", x(Math.max(0, r.value - r.err))).attr("x2", x(r.value + r.err))
      .attr("y1", y + height / 2).attr("y2", y + height / 2);
    g.append("text").attr("class", "cv-val mono").attr("x", x(r.value + (r.err ?? 0)) + 8).attr("y", y + height / 2 + 4).text(format(r.value));
  });
}
