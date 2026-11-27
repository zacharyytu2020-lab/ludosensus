// "How typical is this profile?": percentile of each input among the cleaned dataset's games.
// Descriptive context only (not a prediction). Hollow points = value filled with the training median.
import { duration } from "../motion.js";
import { fmtPercentile, fmtPrice } from "../format.js";
import { showTip, hideTip } from "../tooltip.js";

const d3 = window.d3;
const AXES = [
  ["price", "STORE PRICE", (v) => fmtPrice(v)],
  ["release_year", "RELEASE YEAR", (v) => String(v)],
  ["achievements", "ACHIEVEMENTS", (v) => String(Math.round(v))],
  ["dlc_count", "DLCS", (v) => String(Math.round(v))],
  ["n_languages", "LANGUAGES", (v) => String(v)],
  ["label_count", "LABELS", (v) => String(v)],
];

export function renderRadar(el, profile) {
  el.replaceChildren();
  if (!profile) {
    const p = document.createElement("div");
    p.className = "chart-empty";
    p.textContent = "Run a benchmark to compare this profile with the dataset.";
    el.appendChild(p);
    return;
  }
  const S = 330, WIDTH = 440, CX = WIDTH / 2, C = S / 2, R = 92;
  const r = d3.scaleLinear().domain([0, 100]).range([0, R]);
  const ang = (i) => (i / AXES.length) * 2 * Math.PI - Math.PI / 2;
  const pt = (i, pct) => [Math.cos(ang(i)) * r(pct), Math.sin(ang(i)) * r(pct)];

  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${WIDTH} ${S - 10}`).attr("role", "img")
    .attr("aria-label", "Radar chart of input percentiles: " +
      AXES.map(([k, name]) => `${name.toLowerCase()} ${fmtPercentile(profile[k]?.percentile)}`).join(", "));
  const g = svg.append("g").attr("transform", `translate(${CX},${C - 6})`);

  [25, 50, 75, 100].forEach((v) => g.append("circle")
    .attr("class", `radar-ring${v === 50 ? " is-median" : ""}`).attr("r", r(v)));
  AXES.forEach((_, i) => {
    const [x2, y2] = pt(i, 100);
    g.append("line").attr("class", "radar-spoke").attr("x2", x2).attr("y2", y2);
  });

  const values = AXES.map(([k], i) => ({ i, k, pct: profile[k]?.percentile ?? 0, ...profile[k] }));
  const zero = values.map(() => [0, 0]);
  const shape = values.map((d) => pt(d.i, d.pct));
  const line = d3.line().curve(d3.curveLinearClosed);
  const t = duration(800);
  g.append("path").attr("class", "radar-shape").attr("d", line(t ? zero : shape))
    .transition().duration(t).ease(d3.easeCubicOut).attr("d", line(shape));

  g.selectAll(".radar-dot").data(values).join("circle")
    .attr("class", (d) => `radar-dot${d.imputed ? " is-imputed" : ""}`).attr("r", 3.5)
    .attr("cx", (d) => pt(d.i, d.pct)[0]).attr("cy", (d) => pt(d.i, d.pct)[1])
    .on("mousemove", (ev, d) => showTip(ev, [[AXES[d.i][1]], [`Value ${AXES[d.i][2](d.value)}`],
      [`About ${fmtPercentile(d.pct)}: ${Math.round(d.pct)}% of games have this value or lower`, true],
      ...(d.imputed ? [["Left blank: training median used", true]] : [])]))
    .on("mouseleave", hideTip);

  AXES.forEach(([k, name, fmt], i) => {
    const [x, y] = pt(i, 122);
    const anchor = Math.abs(x) < 8 ? "middle" : x > 0 ? "start" : "end";
    const dy = Math.abs(x) < 8 ? (y < 0 ? -10 : 6) : -4;
    g.append("text").attr("class", "radar-label mono").attr("x", x).attr("y", y + dy).attr("text-anchor", anchor).text(name);
    g.append("text").attr("class", "radar-val mono").attr("x", x).attr("y", y + dy + 15).attr("text-anchor", anchor)
      .text(`${fmt(profile[k].value)} · ${fmtPercentile(profile[k].percentile)}${profile[k].imputed ? "*" : ""}`);
  });
}
