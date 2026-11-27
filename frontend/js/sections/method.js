// 04 Model & Methodology: structured academic evidence (design reference 06, bottom-right).
// Every number comes from the bootstrap JSON (model_info.json, evaluation_extras.json,
// feature_importance.json, reference_stats.json) or the loaded pipeline. Nothing is typed by hand.
import { fmtInt, fmtPct, fmtDelta } from "../format.js";
import { renderFunnel, renderCvDots, renderMetricRadar, renderTestBars, renderConfusion, renderHBars }
  from "../viz/method-charts.js";

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const f3 = (v) => v.toFixed(3);
const NAMES = { price: "Store price", release_year: "Release year", required_age: "Age rating", dlc_count: "DLCs",
  achievements: "Achievements", n_languages: "Languages", windows: "Windows", mac: "macOS", linux: "Linux",
  labels: "Labels (all 60 together)" };

const BADGES = {
  test: ["badge badge--test mono", "Test-set performance"],
  cv: ["badge badge--cv mono", "Cross-validation · training folds"],
  rel: ["badge badge--sens mono", "Model reliance"],
  hist: ["badge badge--hist mono", "Historical data"],
  doc: ["badge mono", "Documentation"],
};

function panel(id, badge, title, cls = "") {
  const p = el("article", `panel m-panel ${cls}`);
  p.id = `m-${id}`;
  const head = el("header", "chart-head");
  head.append(el("span", BADGES[badge][0], BADGES[badge][1]), el("h2", "chart-title", title));
  p.append(head);
  return p;
}

function list(items, cls = "m-list") {
  const ul = el("ul", cls);
  items.forEach((t) => ul.append(el("li", null, t)));
  return ul;
}

export function initMethod(boot) {
  const root = document.getElementById("method-root");
  const info = boot.model_info, M = boot.method, P = boot.pipeline;
  const tuned = boot.tuned_key, base = "Dummy (baseline)";
  const T = info.test_results[tuned], D = info.test_results[base];
  const charts = [];   // [renderFn] re-run on resize

  // ---------- sub navigation ----------
  const sub = document.getElementById("method-subnav");
  [["results", "Results"], ["data", "Data & target"], ["pipeline", "Pipeline"], ["comparison", "Model comparison"],
    ["test", "Test set"], ["confusion", "Confusion matrix"], ["importance", "Feature importance"],
    ["fairness", "Fairness"], ["leakage", "Leakage"], ["responsible", "Privacy & limits"]]
    .forEach(([id, name]) => {
      const a = el("a", "subnav__link", name);
      a.href = `#method/${id}`;
      sub.append(a);
    });

  // ---------- 1. headline metric cards ----------
  const cards = el("section", "m-cards");
  cards.id = "m-results";
  cards.setAttribute("aria-label", "Hold-out test results");
  [["F1", "Main metric · F1 of Popular class"], ["Precision", "Precision"], ["Recall", "Recall"], ["Accuracy", "Accuracy"]]
    .forEach(([k, label], i) => {
      const c = el("div", `panel m-card${i === 0 ? " is-main" : ""}`);
      c.append(el("span", "m-card__label mono", label), el("span", "m-card__value", f3(T[k])));
      const cmp = el("div", "m-card__cmp");
      const bars = el("div", "m-card__bars");
      [[T[k], "is-model"], [D[k], "is-base"]].forEach(([v, cls]) => {
        const b = el("span", `m-card__bar ${cls}`);
        b.style.setProperty("--w", String(v));
        bars.append(b);
      });
      cmp.append(bars, el("span", "m-card__base mono", `Dummy ${f3(D[k])} · ${fmtDelta(T[k], D[k])}`));
      c.append(cmp);
      cards.append(c);
    });
  const target = el("div", "panel m-card m-card--targets");
  const gain = T.F1 - D.F1;
  target.append(el("span", "m-card__label mono", "Success criteria (set before testing)"));
  [[`Test F1 ≥ ${M.targets.f1_min}`, T.F1 >= M.targets.f1_min, `${f3(T.F1)}`],
    [`Gain over Dummy ≥ +${M.targets.gain_over_dummy_min.toFixed(2)}`, gain >= M.targets.gain_over_dummy_min, fmtDelta(T.F1, D.F1)]]
    .forEach(([txt, ok, val]) => {
      const row = el("div", "m-target");
      row.append(el("span", `m-target__mark ${ok ? "is-ok" : "is-no"}`, ok ? "MET" : "NOT MET"), el("span", null, txt),
        el("span", "m-target__val mono", val));
      target.append(row);
    });
  target.append(el("span", "m-card__foot", `${BADGES.test[1]} · ${fmtInt(info.testing_rows)} games, used once`));
  cards.append(target);
  root.append(cards);
  root.append(el("p", "m-round-note",
    `Differences are computed from full-precision scores and then rounded, so they can differ by 0.001 from subtracting the rounded figures shown ` +
    `(F1: ${T.F1.toFixed(5)} − ${D.F1.toFixed(5)} = ${(T.F1 - D.F1).toFixed(5)}, shown as ${fmtDelta(T.F1, D.F1)}).`));

  const grid = el("div", "m-grid");
  root.append(grid);

  // ---------- 2. data & target ----------
  const pData = panel("data", "doc", "Data & target", "span-7");
  const funnel = el("div", "chart chart--short");
  const dl = el("dl", "m-facts");
  const fact = (k, v, link) => {
    dl.append(el("dt", "mono", k));
    const dd = el("dd");
    if (link) { const a = el("a", null, v); a.href = link; a.rel = "noopener noreferrer"; a.target = "_blank"; dd.append(a); }
    else dd.textContent = v;
    dl.append(dd);
  };
  fact("Source", info.dataset_source, info.dataset_url);
  fact("Version", `${info.dataset_version} (as recorded by the notebook export)`);
  fact("Licence", boot.site.licence_status);
  fact("Use", boot.site.educational_note);
  fact("Target", M.target_definition);
  fact("Class balance", `${fmtPct(boot.reference_stats.popular_share)} Popular · ${fmtPct(1 - boot.reference_stats.popular_share)} Not popular`);
  pData.append(funnel, dl);
  grid.append(pData);
  charts.push(() => renderFunnel(funnel, info));

  // ---------- 3. pipeline ----------
  const pPipe = panel("pipeline", "doc", "Pipeline (everything inside one scikit-learn Pipeline)", "span-5");
  const flow = el("ol", "flow");
  const step = (title, body, cls = "") => {
    const li = el("li", `flow__step ${cls}`);
    li.append(el("span", "flow__title mono", title), el("span", "flow__body", body));
    flow.append(li);
  };
  step("Inputs", `${P.numeric_features.length + 1} store-page features`);
  step("Numeric branch", `${P.numeric_features.length} columns · ${P.imputer} imputation → ${P.scaler}`, "is-branch");
  step("Label branch", `${P.label_encoder}: ${P.label_vocabulary_size} most frequent labels as ${P.label_binary ? "yes/no" : "count"} columns`, "is-branch");
  step("Model", `${P.model} · ${P.n_estimators} trees · max depth ${P.max_depth} · min ${P.min_samples_leaf} games per leaf`, "is-model");
  step("Output", "Uncalibrated probability estimate = average of the trees' Popular estimates; above 0.5 → Popular. Not a calibrated probability of real-world success.");
  const proc = list([
    `Split: stratified 80/20 (${fmtInt(info.training_rows)} / ${fmtInt(info.testing_rows)}), seed ${info.random_seed}.`,
    `Comparison: ${M.cv.folds}-fold stratified cross-validation of 4 candidates on a ${fmtInt(M.cv.subsample_rows)}-row training subsample.`,
    `Tuning: GridSearchCV over max_depth ${JSON.stringify(M.tuning_grid.model__max_depth)} × min_samples_leaf ${JSON.stringify(M.tuning_grid.model__min_samples_leaf)} (F1); best: ${Object.entries(info.best_parameters).map(([k, v]) => `${k.replace("model__", "")}=${v}`).join(", ")}, CV F1 ${f3(info.best_cv_f1)}.`,
    "Refit on the full training set; the test set was then used once.",
  ], "m-list m-list--compact");
  pPipe.append(flow, proc);
  grid.append(pPipe);

  // ---------- 4. model comparison ----------
  const pCv = panel("comparison", "cv", "Model comparison: F1 with 5-fold cross-validation", "span-7");
  const cvChart = el("div", "chart chart--short");
  const cvTable = el("table", "m-table");
  const thead = el("thead"); const hr = el("tr");
  ["Model", "F1 (± std)", "Precision", "Recall", "Accuracy"].forEach((h) => hr.append(el("th", "mono", h)));
  thead.append(hr); cvTable.append(thead);
  const tb = el("tbody");
  Object.entries(info.cv_results).sort((a, b) => b[1].F1 - a[1].F1).forEach(([n, r]) => {
    const tr = el("tr", n === info.model ? "is-best" : n.startsWith("Dummy") ? "is-base" : "");
    [n, `${f3(r.F1)} ± ${f3(r["F1 std"])}`, f3(r.Precision), f3(r.Recall), f3(r.Accuracy)].forEach((v, i) => tr.append(el(i ? "td" : "th", i ? "mono" : null, v)));
    tb.append(tr);
  });
  cvTable.append(tb);
  pCv.append(cvChart, el("div", "table-wrap"), el("p", "chart-note", M.cv.note));
  pCv.querySelector(".table-wrap").append(cvTable);
  grid.append(pCv);
  charts.push(() => renderCvDots(cvChart, info.cv_results, info.model));

  const pRadar = panel("radar", "cv", "Four metrics per model", "span-5");
  const radar = el("div", "chart chart--radar");
  const legend = el("div", "m-legend");
  pRadar.append(radar, legend);
  grid.append(pRadar);
  charts.push(() => {
    const names = renderMetricRadar(radar, info.cv_results);
    legend.replaceChildren(...names.map((n, k) => {
      const s = el("span", `m-legend__item mradar-key-${k}`);
      s.append(el("i"), el("span", null, n));
      return s;
    }));
  });

  // ---------- 5. test set ----------
  const pTest = panel("test", "test", `Hold-out test: ${tuned} vs Dummy baseline`, "span-7");
  const testChart = el("div", "chart");
  const tLegend = el("div", "m-legend m-legend--left");
  [["mk-model", tuned], ["mk-base", base], ["mk-target", `F1 target ${M.targets.f1_min}`]].forEach(([cls, t]) => {
    const s = el("span", `m-legend__item ${cls}`); s.append(el("i"), el("span", null, t)); tLegend.append(s);
  });
  pTest.append(tLegend, testChart, el("p", "chart-note",
    `The Dummy baseline guesses at random in the class proportions. The test set (${fmtInt(info.testing_rows)} games) was used once, after tuning.`));
  grid.append(pTest);
  charts.push(() => renderTestBars(testChart, info.test_results, tuned, base, M.targets.f1_min));

  // ---------- 6. confusion matrix ----------
  const cm = boot.evaluation_extras?.confusion_matrix;
  const pCm = panel("confusion", "test", "Confusion matrix (test set)", "span-5");
  const cmChart = el("div", "chart chart--cm");
  pCm.append(cmChart);
  if (cm) {
    const pos = cm.true_positive + cm.false_negative;
    pCm.append(el("p", "chart-note",
      `Of ${fmtInt(pos)} Popular games the model finds ${fmtInt(cm.true_positive)} (${fmtPct(cm.true_positive / pos)}); ` +
      `${fmtInt(cm.false_positive)} Not-popular games are wrongly flagged as Popular. Reproduced from the exported model and data; matches the notebook.`));
    charts.push(() => renderConfusion(cmChart, cm));
  }
  grid.append(pCm);

  // ---------- 7. feature importance ----------
  const imp = boot.feature_importance;
  if (imp) {
    const pImp = panel("importance", "rel", "What the model relies on", "span-12");
    const two = el("div", "m-two");
    const a = el("div"); const b = el("div");
    a.append(el("h3", "m-sub mono", `Permutation importance · training data (${fmtInt(imp.permutation.n_rows)} games)`));
    b.append(el("h3", "m-sub mono", "Impurity importance · top 15 individual inputs"));
    const permChart = el("div", "chart"); const mdiChart = el("div", "chart");
    a.append(permChart); b.append(mdiChart);
    two.append(a, b);
    pImp.append(two, list([
      "Importance shows what this model relies on. It does not show what causes good reviews, nor in which direction an input pushes the score.",
      "Correlated inputs share or split importance (e.g. macOS and Linux, related labels).",
      "Impurity importance favours numeric inputs with many distinct values (price, achievements).",
      `Permutation was measured on training data (F1 before shuffling ${f3(imp.permutation.training_f1_reference)}), so it reflects reliance, not accuracy on new games. The test set was not used.`,
    ], "m-list m-list--compact m-list--caveat"));
    grid.append(pImp);
    charts.push(() => renderHBars(permChart, imp.permutation.features.map((r) => ({
      name: NAMES[r.feature] ?? r.feature, value: r.mean_f1_drop, err: r.std, cls: r.feature === "labels" ? "is-strong" : "" })),
    { label: "Permutation importance (drop in F1 when shuffled) for the 10 inputs.", tip: (r) => [[r.name], [`F1 drops by ${f3(r.value)} ± ${f3(r.err)} when shuffled`]] }));
    charts.push(() => renderHBars(mdiChart, imp.mdi.features.slice(0, 15).map((r) => ({
      name: r.kind === "label" ? r.feature : NAMES[r.feature] ?? r.feature, value: r.importance, cls: r.kind === "label" ? "is-label" : "is-strong" })),
    { height: 22, label: "Top 15 inputs by impurity importance.", tip: (r) => [[r.name], [`Impurity importance ${f3(r.value)}`]] }));
  }

  // ---------- 8. fairness ----------
  const fair = info.fairness_results;
  const groups = Object.entries(fair);
  const pFair = panel("fairness", "test", "Fairness check: free vs paid games (test set)", "span-6");
  const fairChart = el("div", "chart chart--short");
  const gap = Math.abs(groups[0][1].F1 - groups[1][1].F1);
  pFair.append(fairChart, el("p", "chart-note",
    `F1 gap ${f3(gap)} (full precision ${gap.toFixed(4)}). ${groups.map(([g, v]) => `${g}: ${fmtInt(v["n games"])} games, ${fmtPct(v["Popular share"])} Popular`).join(" · ")}. ` +
    "The model is noticeably less reliable for free games."));
  grid.append(pFair);
  charts.push(() => renderHBars(fairChart, groups.map(([g, v]) => ({ name: `${g} (n = ${fmtInt(v["n games"])})`, value: v.F1, cls: g === "Free" ? "is-label" : "is-strong" })),
    { domain: [0, 1], height: 44, left: 150, label: `F1 by group: ${groups.map(([g, v]) => `${g} ${f3(v.F1)}`).join(", ")}.` }));

  // ---------- 9. leakage ----------
  const pLeak = panel("leakage", "doc", "Leakage check: is each column known before release?", "span-12");
  const lt = el("table", "m-table m-table--leak");
  const lh = el("tr"); ["Columns", "Decision", "Why"].forEach((h) => lh.append(el("th", "mono", h)));
  const lthead = el("thead"); lthead.append(lh); lt.append(lthead);
  const ltb = el("tbody");
  M.leakage.forEach((r) => {
    const tr = el("tr");
    tr.append(el("td", null, r.columns));
    const d = el("td"); d.append(el("span", `tag ${r.decision === "Kept" ? "tag--kept" : "tag--removed"} mono`, r.decision)); tr.append(d);
    tr.append(el("td", null, r.reason));
    ltb.append(tr);
  });
  lt.append(ltb);
  const lw = el("div", "table-wrap"); lw.append(lt);
  const risks = el("div", "m-risks");
  const riskList = el("ul", "m-risklist");
  M.temporal_risks.forEach((r) => {
    const li = el("li", `m-risk m-risk--${r.kind}`);
    li.append(el("span", `tag mono ${r.kind === "confirmed" ? "tag--kept" : "tag--possible"}`, r.kind === "confirmed" ? "Confirmed" : "Possible explanation"),
      el("span", null, r.text));
    riskList.append(li);
  });
  risks.append(el("h3", "m-sub mono", "Remaining temporal-leakage risks"), riskList,
    el("p", "chart-note", `Source: ${M.leakage_source}.`));
  const leakTwo = el("div", "m-two m-two--leak");
  leakTwo.append(lw, risks);
  pLeak.append(leakTwo);

  // ---------- 10. privacy, limits, reproducibility ----------
  const pPriv = panel("responsible", "doc", "Privacy & responsible use", "span-6");
  pPriv.append(list(M.privacy));
  const pLim = panel("limits", "doc", "Limitations: where not to trust the model", "span-6");
  pLim.append(list(M.limitations, "m-list m-list--caveat"));
  const pRep = panel("repro", "doc", "Reproducibility", "span-6");
  const lib = info.library_versions;
  pRep.append(list([
    `Random seed ${info.random_seed} everywhere; notebook runs top to bottom (Python ${info.python_version}).`,
    `Libraries: ${Object.entries(lib).map(([k, v]) => `${k} ${v}`).join(", ")}.`,
    "Model files, scores and the cleaned data come from the same notebook run. The website's tests reproduce the test-set scores and confusion matrix from those files.",
    "The model is frozen. It never retrains or updates itself.",
  ]));
  // Rows grouped by similar height: fairness + limitations, leakage (full width), privacy + reproducibility.
  grid.append(pLim, pLeak, pPriv, pRep);

  // ---------- render charts (and again on resize) ----------
  const renderAll = () => charts.forEach((fn) => fn());
  renderAll();
  let timer;
  let lastW = root.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - lastW) < 4) return;
    lastW = root.clientWidth;
    clearTimeout(timer);
    timer = setTimeout(renderAll, 120);
  }).observe(root);
}
