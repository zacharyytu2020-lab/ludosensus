// 01 Overview: cinematic entrance (design reference 06, top-left).
// Every figure comes from the bootstrap JSON (model_info.json, explorer_stats.json); the
// particle sphere is decorative and encodes no data.
import { createSphere } from "../viz/sphere.js";
import { reducedMotion } from "../motion.js";
import { fmtInt } from "../format.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const svg = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

// Small abstract glyphs for the three section entrances (decorative).
// Miniatures of each section's signature visual. Purely decorative: shapes, not data.
function glyph(kind) {
  const s = svg("svg", { viewBox: "0 0 96 96", "aria-hidden": "true", class: "ov-glyph" });
  const C = 48;
  if (kind === "lab") {                               // radial score dial
    const on = ["#D7263D", "#F28AA6", "#C9B8A3", "#F2B84B", "#FF7835"];
    for (let i = 0; i <= 50; i++) {
      const a = (-150 + i * 6) * (Math.PI / 180) - Math.PI / 2;
      const major = i % 10 === 0;
      const lit = i <= 38;
      s.append(svg("line", { x1: C + Math.cos(a) * 28, y1: C + 4 + Math.sin(a) * 28, x2: C + Math.cos(a) * (major ? 40 : 36),
        y2: C + 4 + Math.sin(a) * (major ? 40 : 36), stroke: lit ? on[Math.min(4, Math.floor(i / 8))] : "#232937",
        "stroke-width": 1.4, "stroke-linecap": "round", opacity: lit ? 0.35 + 0.65 * (i / 38) : 1 }));
    }
    s.append(svg("line", { x1: C, y1: C - 34, x2: C, y2: C - 44, stroke: "#E8EDF5", "stroke-width": 2 }));
    s.append(svg("circle", { cx: C, cy: C + 4, r: 22, class: "g-ring" }));
    s.append(svg("circle", { cx: C, cy: C + 4, r: 2.5, fill: "#FF7835" }));
  } else if (kind === "explorer") {                   // galaxy: sheaves + bundled links
    const cols = ["#F2B84B", "#FF7835", "#F28AA6", "#D7263D", "#EAC18A"];
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2 - Math.PI / 2;
      const len = 8 + ((k * 13) % 17);
      const [sx, sy] = [C + Math.cos(a) * 22, C + Math.sin(a) * 22];
      for (let j = -2; j <= 2; j++) {
        const b = a + j * 0.045, L = len * (0.7 + 0.3 * ((k + j * 3) % 4) / 3);
        s.append(svg("line", { x1: sx, y1: sy, x2: C + Math.cos(b) * (22 + L), y2: C + Math.sin(b) * (22 + L),
          stroke: cols[(k + Math.abs(j)) % 5], "stroke-width": 0.6, opacity: 0.85 }));
      }
      s.append(svg("circle", { cx: C + Math.cos(a) * 18, cy: C + Math.sin(a) * 18, r: 1.1, fill: cols[k % 5] }));
    }
    [[0.4, 3.1], [1.6, 4.2], [2.6, 5.4], [4.4, 0.9]].forEach(([a, b]) => {
      const p = (t) => [C + Math.cos(t) * 17, C + Math.sin(t) * 17];
      const [x1, y1] = p(a), [x2, y2] = p(b);
      s.append(svg("path", { d: `M${x1},${y1} Q${C},${C} ${x2},${y2}`, fill: "none", stroke: "#F28AA6", "stroke-width": 0.8, opacity: 0.7 }));
    });
  } else {                                            // evidence: confusion matrix + bars + target
    [[0, 0, 0.85, "#FF7835"], [1, 0, 0.35, "#F28AA6"], [0, 1, 0.5, "#F28AA6"], [1, 1, 0.65, "#FF7835"]].forEach(([c, r, o, f]) =>
      s.append(svg("rect", { x: 12 + c * 19, y: 14 + r * 19, width: 17, height: 17, fill: f, "fill-opacity": o, rx: 1 })));
    [[60, 22], [69, 34], [78, 44]].forEach(([x, h], i) =>
      s.append(svg("rect", { x, y: 70 - h, width: 6, height: h, fill: i === 2 ? "#FF7835" : "#3A4252" })));
    s.append(svg("line", { x1: 56, x2: 88, y1: 70, y2: 70, class: "g-axis" }));
    s.append(svg("line", { x1: 56, x2: 88, y1: 36, y2: 36, class: "g-target" }));
    s.append(svg("path", { d: "M12,80 L30,74 L48,77 L88,60", fill: "none", stroke: "#EAC18A", "stroke-width": 1.2 }));
  }
  return s;
}

export function initOverview(boot) {
  const root = document.getElementById("overview-root");
  const info = boot.model_info;
  const tuned = info.test_results[boot.tuned_key];
  const base = info.test_results["Dummy (baseline)"];
  const nLabels = boot.vocabulary.length;

  // ---------------- hero ----------------
  const hero = el("section", "ov-hero");
  hero.setAttribute("aria-labelledby", "h-overview");
  const stage = el("div", "ov-hero__stage");
  const canvas = el("canvas", "ov-sphere");
  canvas.setAttribute("aria-hidden", "true");
  stage.append(canvas, el("span", "ov-deco mono", "Decorative particle field · not data"));

  const copy = el("div", "ov-hero__copy");
  const kicker = el("p", "ov-kicker mono");
  kicker.append(el("span", null, "[ Game reception benchmark ]"), el("span", "ov-kicker__idx", "01 / 04"));
  const h1 = el("h1", "ov-title view-title");
  h1.id = "h-overview";
  h1.tabIndex = -1;
  h1.append(el("span", "ov-title__line", "How do players"), el("span", "ov-title__line", "receive games"),
    el("span", "ov-title__line ov-title__line--hot", "like yours?"));
  const lede = el("p", "ov-lede",
    `LudoSensus benchmarks a game's store profile against ${fmtInt(info.cleaned_rows)} released Steam games. ` +
    "A frozen machine-learning model estimates whether games like it were usually rated Popular (at least 80% positive reviews), " +
    "and every answer comes with the data behind it.");
  const ctas = el("div", "ov-ctas");
  const a1 = el("a", "btn btn--primary ov-cta");
  a1.href = "#lab";
  a1.append(el("span", null, "Open the Prediction Lab"), el("span", null, "→"));
  const a2 = el("a", "btn ov-cta ov-cta--ghost");
  a2.href = "#explorer";
  a2.append(el("span", null, "Explore the Game Galaxy"));
  ctas.append(a1, a2);
  const scope = el("p", "ov-scope", "A benchmark against released games, not a validated pre-release forecast. It does not predict sales, revenue or player numbers.");
  copy.append(kicker, h1, lede, ctas, scope);
  hero.append(stage, copy);

  // ---------------- metrics strip (all from JSON) ----------------
  const kpis = el("section", "ov-kpis");
  kpis.setAttribute("aria-label", "Key figures");
  const kpi = (value, label, sub, key) => {
    const k = el("div", "ov-kpi");
    k.dataset.kpi = key;
    k.append(el("span", "ov-kpi__value", value), el("span", "ov-kpi__label mono", label));
    if (sub) k.append(el("span", "ov-kpi__sub", sub));
    return k;
  };
  kpis.append(
    kpi(fmtInt(info.cleaned_rows), "Released games analysed", `from ${fmtInt(info.raw_rows)} raw rows, ≥ ${info.minimum_reviews} reviews each`, "cleaned_rows"),
    kpi(tuned.F1.toFixed(3), "Test F1 · main metric", `Dummy baseline ${base.F1.toFixed(3)} · ${fmtInt(info.testing_rows)} unseen games`, "test_f1"),
    kpi(String(nLabels), "Genres, features & tags", "plus price, year, age rating, DLCs, achievements, languages, platforms", "labels"),
    kpi(`${Math.round(info.positive_review_threshold * 100)}%`, "Positive reviews = Popular", "the yes/no target the model predicts", "threshold"),
  );

  // ---------------- section entrances ----------------
  const trio = el("section", "ov-trio");
  trio.setAttribute("aria-label", "Sections");
  [
    ["lab", "#lab", "02", "Prediction Lab", "Benchmark a profile",
      "Enter price, release year, platforms and labels. Get the model's uncalibrated probability estimate, a price-sensitivity curve and historical context."],
    ["explorer", "#explorer", "03", "Data Explorer", "Game Galaxy",
      "The whole dataset as a radial map of 60 labels, release years and co-occurring labels. Filter, pin and compare."],
    ["method", "#method", "04", "Model & Methodology", "The evidence",
      "Pipeline, five-fold model comparison, the single hold-out test, errors, feature importance, fairness, leakage and limits."],
  ].forEach(([kind, href, num, name, title, text]) => {
    const a = el("a", `ov-card ov-card--${kind}`);
    a.href = href;
    const top = el("div", "ov-card__top");
    top.append(el("span", "ov-card__num mono", `${num} / ${name}`), glyph(kind));
    a.append(top, el("h2", "ov-card__title", title), el("p", "ov-card__text", text), el("span", "ov-card__go mono", "Enter →"));
    trio.append(a);
  });

  // ---------------- purpose & limits + attribution ----------------
  const about = el("section", "ov-about");
  const does = el("div", "ov-about__col");
  does.append(el("h2", "ov-about__h mono", "What it does"));
  const ul1 = el("ul", "ov-list");
  ["Compares a store-page profile with patterns in released Steam games.",
    "Shows how the model's score responds to price, and how typical the profile is.",
    "Explains every number: data source, test results, errors and fairness."].forEach((t) => ul1.append(el("li", null, t)));
  does.append(ul1);
  const doesnt = el("div", "ov-about__col");
  doesnt.append(el("h2", "ov-about__h mono", "What it does not do"));
  const ul2 = el("ul", "ov-list ov-list--not");
  ["Predict sales, revenue, player numbers or commercial success.",
    "Give a calibrated probability: the score is an uncalibrated probability estimate.",
    "Store anything you type, or learn from your inputs."].forEach((t) => ul2.append(el("li", null, t)));
  doesnt.append(ul2);
  const credit = el("div", "ov-credit");
  credit.append(el("p", "ov-credit__label mono", "Academic project"),
    el("p", "ov-credit__title", "Predicting Steam Game Popularity Using Machine Learning"),
    el("p", "ov-credit__by", "ICT336 Machine Learning · Group Phoenix · Section 131 · International College, Rangsit University · 2026"),
    el("p", "ov-credit__note",
      `Data: ${info.dataset_source} by Martin Bustos (Fronkon Games), Kaggle version ${info.dataset_version}. Licence: ${boot.site.licence_short}. ` +
      `${boot.site.educational_note} LudoSensus is a temporary project name.`));
  about.append(does, doesnt, credit);

  root.append(hero, kpis, trio, about);
  createSphere(canvas, { reducedMotion: reducedMotion() });
}
