// Model sensitivity to price: the model's score for the same profile at other stored prices.
// Describes model behaviour only (not a causal effect of price on reception).
import { duration } from "../motion.js";
import { fmtScore } from "../format.js";
import { showTip, hideTip } from "../tooltip.js";

const d3 = window.d3;

export function renderSensitivity(el, data) {
  el.replaceChildren();
  if (!data) {
    const p = document.createElement("div");
    p.className = "chart-empty";
    p.textContent = "Run a benchmark to see how the model's score responds to price.";
    el.appendChild(p);
    return;
  }
  const { prices, scores, userPrice, userScore, p99 } = data;
  const W = Math.max(el.clientWidth, 240), H = 250;
  const m = { t: 18, r: 14, b: 34, l: 38 };
  const pts = prices.map((p, i) => ({ p, s: scores[i] }));

  const x = d3.scaleLinear().domain([0, d3.max(prices)]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);

  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "img")
    .attr("aria-label", `Line chart of model score against stored price from $0 to $${d3.max(prices)}. ` +
      `At your price ($${userPrice}) the score is ${fmtScore(userScore)}.`);

  const defs = svg.append("defs");
  const grad = defs.append("linearGradient").attr("id", "sens-grad").attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", 1);
  grad.append("stop").attr("offset", "0%").attr("stop-color", "#FF7835").attr("stop-opacity", 0.22);
  grad.append("stop").attr("offset", "100%").attr("stop-color", "#FF7835").attr("stop-opacity", 0);

  // Price range with few training games (above the 99th percentile)
  if (p99 < d3.max(prices)) {
    svg.append("rect").attr("class", "thin-zone").attr("x", x(p99)).attr("y", m.t)
      .attr("width", x(d3.max(prices)) - x(p99)).attr("height", H - m.b - m.t);
    svg.append("text").attr("class", "zone-label mono").attr("x", x(p99) + 6).attr("y", m.t + 12)
      .text("FEW TRAINING GAMES");
  }

  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(Math.min(7, Math.floor(W / 70))).tickFormat((d) => `$${d}`).tickSizeOuter(0));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".2f")).tickSizeOuter(0));

  svg.append("line").attr("class", "threshold").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0.5)).attr("y2", y(0.5));
  svg.append("text").attr("class", "thr-label mono").attr("x", m.l + 6).attr("y", y(0.5) + 14)
    .attr("text-anchor", "start").text("CUT-OFF 0.5");

  const area = d3.area().x((d) => x(d.p)).y0(y(0)).y1((d) => y(d.s)).curve(d3.curveMonotoneX);
  const line = d3.line().x((d) => x(d.p)).y((d) => y(d.s)).curve(d3.curveMonotoneX);
  svg.append("path").datum(pts).attr("class", "sens-area").attr("d", area);
  const path = svg.append("path").datum(pts).attr("class", "sens-line").attr("d", line);

  const len = path.node().getTotalLength();
  const t = duration(800);
  if (t) {
    path.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
      .transition().duration(t).ease(d3.easeCubicOut).attr("stroke-dashoffset", 0)
      .on("end", function () { d3.select(this).attr("stroke-dasharray", null); });
  }

  svg.append("g").selectAll("circle").data(pts.filter((d) => d.p !== userPrice)).join("circle")
    .attr("class", "sens-dot").attr("r", 2.5).attr("cx", (d) => x(d.p)).attr("cy", (d) => y(d.s));

  svg.append("path").attr("class", "you-mark")
    .attr("d", d3.symbol(d3.symbolDiamond, 90)())
    .attr("transform", `translate(${x(userPrice)},${y(userScore)})`);
  svg.append("text").attr("class", "zone-label mono").attr("x", x(userPrice)).attr("y", y(userScore) - 12)
    .attr("text-anchor", x(userPrice) > W - 60 ? "end" : "middle").text("YOU");

  // Hover: nearest price point
  const bis = d3.bisector((d) => d.p).center;
  svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", H - m.t - m.b)
    .attr("fill", "transparent")
    .on("mousemove", (ev) => {
      const d = pts[bis(pts, x.invert(d3.pointer(ev)[0]))];
      showTip(ev, [[`Stored price $${d.p.toFixed(2)}`], [`Model score ${fmtScore(d.s)}`],
        [d.s > 0.5 ? "Would be classed Popular" : "Would be classed Not popular", true]]);
    })
    .on("mouseleave", hideTip);
}
