// Radial score dial: 101 fine ticks on a 300° arc (0 at lower-left, 1 at lower-right).
// The 0.5 cut-off sits at the top, so "Not popular" is the left half and "Popular" the right half.
import { duration } from "../motion.js";
import { fmtScore } from "../format.js";

const d3 = window.d3;
const SIZE = 320, C = SIZE / 2;
const START = -150, END = 150;                    // degrees, 0 = top
const N = 101;
const angle = (v) => START + (END - START) * v;   // value 0..1 -> degrees
const rad = (deg) => ((deg - 90) * Math.PI) / 180;

function build(el) {
  const svg = d3.select(el).append("svg").attr("viewBox", `0 -14 ${SIZE} ${SIZE + 14}`)
    .attr("aria-hidden", "true");
  const g = svg.append("g").attr("transform", `translate(${C},${C})`);

  g.append("circle").attr("class", "ring").attr("r", 104);
  g.append("circle").attr("class", "ring").attr("r", 150).attr("stroke-dasharray", "1 5");

  const ticks = d3.range(N).map((i) => i / (N - 1));
  g.append("g").attr("class", "ticks").selectAll("line").data(ticks).join("line")
    .attr("class", (v) => `tick${Math.abs(v - 0.5) < 1e-9 ? " is-threshold" : ""}`)
    .each(function (v) {
      const a = rad(angle(v));
      const major = Math.round(v * 100) % 10 === 0;
      const r0 = 116, r1 = major ? 142 : 134;
      d3.select(this).attr("x1", Math.cos(a) * r0).attr("y1", Math.sin(a) * r0)
        .attr("x2", Math.cos(a) * r1).attr("y2", Math.sin(a) * r1);
    });

  // Thin continuous progress arc on the inner ring
  g.append("path").attr("class", "progress");

  const lbl = (v, text, dy = 0) => {
    const a = rad(angle(v));
    g.append("text").attr("class", "cut").attr("text-anchor", "middle")
      .attr("x", Math.cos(a) * 162).attr("y", Math.sin(a) * 162 + dy).text(text);
  };
  lbl(0, "0", 4); lbl(1, "1", 4); lbl(0.5, "CUT-OFF 0.5", -2);

  g.append("text").attr("class", "sub mono").attr("text-anchor", "middle").attr("y", -40).text("MODEL SCORE");
  g.append("text").attr("class", "score").attr("text-anchor", "middle").attr("y", 18).text("—");
  g.append("text").attr("class", "verdict mono").attr("text-anchor", "middle").attr("y", 46).text("AWAITING INPUT");
  g.append("text").attr("class", "sub mono").attr("text-anchor", "middle").attr("y", 64).text("UNCALIBRATED");
  return svg;
}

export function renderDial(el, result) {
  const svg = d3.select(el).select("svg").empty() ? build(el) : d3.select(el).select("svg");
  const g = svg.select("g");
  const score = result ? result.score : null;
  const t = duration(900);

  el.setAttribute("aria-label", result
    ? `Model score ${fmtScore(score)} out of 1, classified ${result.label}. Cut-off 0.5.`
    : "Model score dial, no prediction yet");

  g.selectAll(".tick:not(.is-threshold)")
    .classed("is-on", false)
    .attr("opacity", 1)
    .filter((v) => score != null && v <= score + 1e-9)
    .transition().delay((v) => (t ? v * t * 0.8 : 0)).duration(0)
    .attr("opacity", (v) => 0.35 + 0.65 * (v / Math.max(score, 0.01)))
    .on("start", function () { d3.select(this).classed("is-on", true); });

  const toRad = (v) => (angle(v) * Math.PI) / 180;
  const path = g.select(".progress");
  const prev = path.property("_v") ?? 0;
  path.property("_v", score ?? 0)
    .transition().duration(t).ease(d3.easeCubicOut)
    .attrTween("d", () => {
      const i = d3.interpolate(prev, score ?? 0);
      return (k) => {
        const v = i(k);
        return d3.arc().innerRadius(104).outerRadius(104)
          .startAngle(toRad(0)).endAngle(toRad(v))();
      };
    });

  const scoreText = g.select(".score");
  if (score == null) {
    scoreText.text("—");
  } else {
    const from = Number(scoreText.property("_v") ?? 0);
    scoreText.property("_v", score).transition().duration(t).ease(d3.easeCubicOut)
      .tween("text", function () {
        const i = d3.interpolate(from, score);
        return (k) => { this.textContent = fmtScore(i(k)); };
      });
  }
  g.select(".verdict").text(result ? result.label.toUpperCase() : "AWAITING INPUT");
}
