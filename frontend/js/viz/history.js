// Historical share of games rated Popular by stored-price bucket (from reference_stats.json).
import { duration } from "../motion.js";
import { fmtPct, fmtInt, fmtBucket } from "../format.js";
import { showTip, hideTip } from "../tooltip.js";

const d3 = window.d3;

export function renderHistory(el, buckets, overall, userBucket) {
  el.replaceChildren();
  const W = Math.max(el.clientWidth, 240), H = 220;
  const m = { t: 24, r: 8, b: 30, l: 8 };
  const x = d3.scaleBand().domain(buckets.map((b) => b.bucket)).range([m.l, W - m.r]).padding(0.38);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);

  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", "Bar chart: share of games rated Popular by price bucket. " +
      buckets.map((b) => `${fmtBucket(b.bucket)} ${fmtPct(b.popular_share)} of ${fmtInt(b.n_games)} games`).join("; ") +
      `. All games ${fmtPct(overall)}.`);

  // baseline track for each bar (full height, very faint) for a precise instrument look
  svg.append("g").selectAll("rect").data(buckets).join("rect")
    .attr("x", (d) => x(d.bucket)).attr("width", x.bandwidth()).attr("y", y(1)).attr("height", y(0) - y(1))
    .attr("fill", "rgba(232,237,245,0.025)");

  const t = duration(700);
  svg.append("g").selectAll("rect").data(buckets).join("rect")
    .attr("class", (d) => `bar${d.bucket === userBucket ? " is-you" : ""}`)
    .attr("x", (d) => x(d.bucket)).attr("width", x.bandwidth())
    .attr("y", y(0)).attr("height", 0)
    .on("mousemove", (ev, d) => showTip(ev, [[fmtBucket(d.bucket)], [`${fmtPct(d.popular_share, 1)} rated Popular`],
      [`${fmtInt(d.n_games)} games in the cleaned dataset`, true]]))
    .on("mouseleave", hideTip)
    .transition().duration(t).delay((d, i) => (t ? i * 50 : 0)).ease(d3.easeCubicOut)
    .attr("y", (d) => y(d.popular_share)).attr("height", (d) => y(0) - y(d.popular_share));

  svg.append("g").selectAll("text").data(buckets).join("text")
    .attr("class", (d) => `bar-label bar-label--in mono${d.bucket === userBucket ? " is-you" : ""}`)
    .attr("x", (d) => x(d.bucket) + x.bandwidth() / 2).attr("y", (d) => y(d.popular_share) + 16)   // inside the bar top
    .attr("text-anchor", "middle").text((d) => fmtPct(d.popular_share));

  svg.append("line").attr("class", "avg-line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(overall)).attr("y2", y(overall));
  svg.append("text").attr("class", "avg-label mono").attr("x", W - m.r).attr("y", y(overall) - 6)
    .attr("text-anchor", "end").text(`ALL GAMES ${fmtPct(overall)}`);

  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickFormat(fmtBucket).tickSize(0).tickPadding(10))
    .call((g) => g.select(".domain").remove());
}
