// GAME GALAXY: radial computational-art view of the cleaned dataset (aggregates only).
//
// Encodings (every analytical mark traces to explorer_stats.json / feature_importance.json):
//   • 60 label nodes on an orbit, equal angular spacing in three arcs (Genres / Store features / Tags).
//     Equal angles on purpose: labels overlap (a game has ~13), so angle must NOT mean "share of games".
//   • Node size  = games with the label under the current price/year filter        [FILTERED]
//   • Node colour = label's Popular share minus the filtered all-games share        [FILTERED]
//   • Year rays: from each label a sheaf of fine lines, one per release year 2005→2025 (clockwise);
//     length = games that year (√ scale), colour = that year's Popular share vs the same reference.
//     Cells with < 30 games are drawn grey and dashed (low sample)                   [FILTERED]
//   • Inner bundled curves: label pairs that appear on the same games more often than chance
//     (lift ≥ threshold), routed through their group hubs; width = shared games; colour = Popular share
//     of games with both labels vs ALL games; dashed = fewer than 100 shared games    [UNFILTERED]
//   • Outer tick ring: impurity importance of each label in the frozen model          [MODEL RELIANCE]
//   • Drifting particles in the background are decorative only                       [DECORATIVE]
import { divergeColor, rgba, LOW_SAMPLE } from "../explorer/colors.js";
import { MIN_N } from "../explorer/aggregate.js";
import { reducedMotion } from "../motion.js";
import { fmtInt, fmtPct } from "../format.js";

const d3 = window.d3;
const TAU = Math.PI * 2;
const GAP = (5 * Math.PI) / 180;              // gap between the three label groups
const LINK_LOW_SAMPLE = 100;

export function createGalaxy(host, cfg) {
  const { explorer, importance, onFocus = () => {}, onSelect = () => {} } = cfg;
  const groups = Object.entries(explorer.groups);
  const totals = explorer.label_totals;
  const rayIdx = explorer.years.map((y, i) => i).filter((i) => typeof explorer.years[i] === "number");
  const globalShare = explorer.popular_share;

  // Stable order: by group, then by overall Popular share (gives smooth colour sweeps like ref. 01).
  const order = [];
  groups.forEach(([g, toks], gi) => [...toks]
    .sort((a, b) => totals[a].popular_share - totals[b].popular_share)
    .forEach((t) => order.push({ token: t, group: g, gi })));

  // DOM layers
  host.replaceChildren();
  const stage = document.createElement("div");
  stage.className = "galaxy__stage";
  const dust = document.createElement("canvas");
  dust.className = "galaxy__dust";
  dust.setAttribute("aria-hidden", "true");
  const lines = document.createElement("canvas");
  lines.className = "galaxy__lines";
  lines.setAttribute("aria-hidden", "true");
  stage.append(dust, lines);
  host.append(stage);
  const svg = d3.select(stage).append("svg").attr("class", "galaxy__svg")
    .attr("role", "group").attr("aria-label",
      "Game Galaxy: 60 genre, store-feature and tag labels arranged in a circle. Use the arrow keys to move between labels and Enter to pin one. A sortable table with the same numbers is available under Table view.");

  const st = {
    size: 0, dpr: 1, geo: null,
    shown: null, target: null,            // display state (tweened) and target state
    links: [], layers: { rays: true, links: true, model: true }, groupFocus: null,
    hover: null, selected: null, focusIdx: 0,
    tween: null, dustTimer: null, visible: true,
  };

  const imp = Object.fromEntries((importance?.mdi.features ?? []).filter((r) => r.kind === "label").map((r) => [r.feature, r.importance]));
  const maxImp = Math.max(...Object.values(imp), 1e-9);

  // ---------------- geometry ----------------
  function geometry(size) {
    const showLabels = size >= 600;
    // Leave room outside the ring for radial labels (display names are capped at 19 characters).
    const R = showLabels ? size / 2 - 154 : (size / 2) * 0.93;   // 12 px labels, capped at 19 characters
    const slot = (TAU - GAP * groups.length) / order.length;
    let a = -Math.PI / 2 + GAP / 2;
    let lastG = 0;
    const pos = {};
    order.forEach((o, i) => {
      if (o.gi !== lastG) { a += GAP; lastG = o.gi; }
      pos[o.token] = { theta: a + slot / 2, i, ...o };
      a += slot;
    });
    const hubs = groups.map(([g, toks]) => {
      const th = toks.map((t) => pos[t].theta);
      const mid = (Math.min(...th) + Math.max(...th)) / 2;
      return { group: g, theta: mid, from: Math.min(...th) - slot / 2, to: Math.max(...th) + slot / 2 };
    });
    return {
      size, c: size / 2, R, slot, pos, hubs, showLabels,
      rHub: 0.15 * R, rNode: 0.41 * R, rSplit: 0.49 * R, rRayMax: 0.905 * R, rModel: 0.94 * R, modelLen: 0.075 * R,
      rLabel: 1.04 * R,
    };
  }
  const P = (r, th) => [Math.cos(th) * r, Math.sin(th) * r];

  // ---------------- state ----------------
  function toState(stats) {
    const labels = {};
    let maxYear = 1, maxN = 1;
    for (const o of order) {
      const l = stats.labels[o.token];
      const ys = rayIdx.map((yi) => l.years[yi]);
      ys.forEach((y) => { if (y.inRange) maxYear = Math.max(maxYear, y.n); });
      maxN = Math.max(maxN, l.n);
      labels[o.token] = {
        n: l.n, share: l.share, low: l.lowSample,
        yn: ys.map((y) => (y.inRange ? y.n : 0)),
        ys: ys.map((y) => y.share),
        ylow: ys.map((y) => y.n < MIN_N),
      };
    }
    return { overallN: stats.overall.n, overallShare: stats.overall.share, maxYear, maxN, labels };
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  function mix(a, b, t) {
    if (!a) return b;
    const labels = {};
    for (const k of Object.keys(b.labels)) {
      const x = a.labels[k], y = b.labels[k];
      labels[k] = {
        n: lerp(x.n, y.n, t), share: y.share == null ? null : x.share == null ? y.share : lerp(x.share, y.share, t), low: y.low,
        yn: y.yn.map((v, i) => lerp(x.yn[i], v, t)),
        ys: y.ys.map((v, i) => (v == null ? null : x.ys[i] == null ? v : lerp(x.ys[i], v, t))),
        ylow: y.ylow,
      };
    }
    return {
      overallN: lerp(a.overallN, b.overallN, t), overallShare: lerp(a.overallShare ?? 0, b.overallShare ?? 0, t),
      maxYear: lerp(a.maxYear, b.maxYear, t), maxN: lerp(a.maxN, b.maxN, t), labels,
    };
  }
  function zeroState(b) {
    const labels = {};
    for (const [k, v] of Object.entries(b.labels)) labels[k] = { ...v, n: 0, yn: v.yn.map(() => 0) };
    return { ...b, overallN: 0, labels };
  }

  // ---------------- canvas: links + rays ----------------
  const focusToken = () => st.hover ?? st.selected;
  function emphasis(token, group) {
    const f = focusToken();
    if (f) return token === f ? 1 : 0.24;
    if (st.groupFocus) return group === st.groupFocus ? 1 : 0.2;
    return 1;
  }

  function drawLines() {
    const g = st.geo, S = st.shown;
    if (!g || !S) return;
    const ctx = lines.getContext("2d");
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.clearRect(0, 0, g.size, g.size);
    ctx.translate(g.c, g.c);

    // soft core light (decorative glow behind the hub)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, g.rNode * 1.1);
    glow.addColorStop(0, "rgba(255,120,53,0.16)");
    glow.addColorStop(0.5, "rgba(215,38,61,0.05)");
    glow.addColorStop(1, "rgba(9,11,16,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, g.rNode * 1.1, 0, TAU); ctx.fill();

    // Power scale (exponent 0.4): counts per label-year range from 1 to ~4,000. A square-root scale left most
    // rays as stubs; a log scale made every sheaf the same length. Rings at 10 / 100 / 1,000 games are labelled.
    const powLen = d3.scalePow().exponent(0.4).domain([0, Math.max(10, S.maxYear)]).range([0, g.rRayMax - g.rSplit]).clamp(true);
    const len = (n) => (n < 1 ? 0 : powLen(n));
    const f = focusToken();

    // scale rings for ray length (legend)
    ctx.setLineDash([1, 4]);
    ctx.strokeStyle = "rgba(232,237,245,0.10)";
    ctx.lineWidth = 1;
    st.scaleTicks = scaleTicks(S.maxYear).map((v) => ({ v, r: g.rSplit + len(v) }));
    st.scaleTicks.forEach(({ r }) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); });
    ctx.setLineDash([]);

    ctx.globalCompositeOperation = "lighter";

    // co-occurrence links (UNFILTERED)
    if (st.layers.links) {
      const curve = d3.line().curve(d3.curveBundle.beta(0.82)).context(ctx);
      const maxLinkN = d3.max(st.links, (l) => l.n) || 1;
      const hubOf = Object.fromEntries(g.hubs.map((h) => [h.group, P(g.rHub, h.theta)]));
      for (const l of st.links) {
        const A = g.pos[l.a], B = g.pos[l.b];
        const involved = f && (l.a === f || l.b === f);
        let alpha = f ? (involved ? 0.85 : 0.025) : st.groupFocus
          ? (A.group === st.groupFocus || B.group === st.groupFocus ? 0.3 : 0.03) : 0.2;
        const pts = [P(g.rNode - 9, A.theta), hubOf[A.group]];
        if (A.group !== B.group) pts.push([0, 0]);
        pts.push(hubOf[B.group], P(g.rNode - 9, B.theta));
        ctx.beginPath();
        curve(pts);
        ctx.setLineDash(l.n < LINK_LOW_SAMPLE ? [2, 3] : []);
        ctx.lineWidth = (0.35 + 2.4 * Math.sqrt(l.n / maxLinkN)) * (involved ? 1.4 : 1);
        ctx.strokeStyle = rgba(divergeColor(l.popular_share - globalShare), alpha);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // stems + year rays (FILTERED)
    const ref = S.overallShare;
    for (const o of order) {
      const L = S.labels[o.token];
      const th = g.pos[o.token].theta;
      const em = emphasis(o.token, o.group);
      const base = L.low || L.share == null ? LOW_SAMPLE : divergeColor(L.share - ref);
      const [sx, sy] = P(g.rSplit, th);
      if (L.n > 0.5) {
        ctx.beginPath();
        ctx.moveTo(...P(g.rNode + 7, th));
        ctx.lineTo(sx, sy);
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(base, 0.55 * em);
        ctx.stroke();
      }
      if (!st.layers.rays) continue;
      const k = L.yn.length;
      for (let i = 0; i < k; i++) {
        const n = L.yn[i];
        if (n < 1) continue;
        const t = k === 1 ? 0 : i / (k - 1) - 0.5;            // −0.5 … +0.5, oldest year first
        const rth = th + t * g.slot * 0.86;
        const r = g.rSplit + len(n);
        const [ex, ey] = P(r, rth);
        const low = L.ylow[i] || L.ys[i] == null;
        const col = low ? LOW_SAMPLE : divergeColor(L.ys[i] - ref);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.setLineDash(low ? [1.5, 2.5] : []);
        ctx.lineWidth = o.token === f ? 1.25 : 0.8;
        ctx.strokeStyle = rgba(col, (low ? 0.35 : 0.72) * em);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(ex, ey, low ? 0.7 : n > 400 ? 1.7 : 1.15, 0, TAU);
        ctx.fillStyle = rgba(col, (low ? 0.45 : 0.95) * em);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function scaleTicks(max) {
    return [10, 100, 1000].filter((v) => v <= max);
  }

  // ---------------- SVG: nodes, labels, model ring, centre ----------------
  let gRoot, nodeSel, labelSel, modelSel, wedgeSel, centre, scaleSel;
  function buildSvg() {
    const g = st.geo;
    svg.attr("viewBox", `0 0 ${g.size} ${g.size}`).attr("width", g.size).attr("height", g.size)
      .classed("is-compact", !g.showLabels);
    svg.selectAll("*").remove();
    gRoot = svg.append("g").attr("transform", `translate(${g.c},${g.c})`);
    const arc = d3.arc();

    // group orbits + names
    g.hubs.forEach((h) => {
      gRoot.append("path").attr("class", "gx-orbit")
        .attr("d", arc({ innerRadius: g.rNode, outerRadius: g.rNode, startAngle: h.from + Math.PI / 2, endAngle: h.to + Math.PI / 2 }));
      gRoot.append("path").attr("class", "gx-orbit gx-orbit--split")
        .attr("d", arc({ innerRadius: g.rSplit, outerRadius: g.rSplit, startAngle: h.from + Math.PI / 2, endAngle: h.to + Math.PI / 2 }));
      const [hx, hy] = P(g.rHub, h.theta);
      gRoot.append("circle").attr("class", "gx-hub").attr("cx", hx).attr("cy", hy).attr("r", 2.2);
      // Group name on a curved path just inside the node orbit; bottom-half paths run anticlockwise so text stays upright.
      // Compact (mobile) layout: omitted, because it collides with the centre statistics.
      if (!g.showLabels) return;
      const id = `gx-arc-${h.group.replace(/\W+/g, "")}`;
      const r = g.rNode - 34, bottom = Math.sin(h.theta) > 0.15;
      const path = d3.path();
      if (bottom) { path.moveTo(...P(r, h.to)); path.arc(0, 0, r, h.to, h.from, true); }
      else { path.moveTo(...P(r, h.from)); path.arc(0, 0, r, h.from, h.to, false); }
      gRoot.append("path").attr("id", id).attr("d", path.toString()).attr("fill", "none");
      gRoot.append("text").attr("class", "gx-group mono").attr("dy", bottom ? "0.7em" : "0")
        .append("textPath").attr("href", `#${id}`).attr("startOffset", "50%").attr("text-anchor", "middle")
        .text(h.group === "Descriptive tags" ? "TAGS" : h.group.toUpperCase());
    });

    scaleSel = gRoot.append("g").attr("class", "gx-scale");

    modelSel = gRoot.append("g").attr("class", "gx-model").selectAll("line").data(order).join("line")
      .each(function (o) {
        const th = g.pos[o.token].theta, v = imp[o.token] ?? 0;
        const [x1, y1] = P(g.rModel, th), [x2, y2] = P(g.rModel + g.modelLen * (v / maxImp), th);
        d3.select(this).attr("x1", x1).attr("y1", y1).attr("x2", x2).attr("y2", y2);
      });

    // hover wedges (pointer targets for each label slot)
    wedgeSel = gRoot.append("g").attr("class", "gx-wedges").selectAll("path").data(order).join("path")
      .attr("class", "gx-wedge")
      .attr("d", (o) => {
        const th = g.pos[o.token].theta + Math.PI / 2;
        return arc({ innerRadius: g.rNode - 12, outerRadius: g.R * 1.16, startAngle: th - g.slot / 2, endAngle: th + g.slot / 2 });
      })
      .on("pointerenter", (ev, o) => setHover(o.token))
      .on("pointerleave", () => setHover(null))
      .on("click", (ev, o) => toggleSelect(o.token));

    nodeSel = gRoot.append("g").attr("class", "gx-nodes").selectAll("g").data(order).join("g")
      .attr("class", "gx-node").attr("tabindex", (o, i) => (i === st.focusIdx ? 0 : -1)).attr("role", "button")
      .attr("transform", (o) => { const [x, y] = P(g.rNode, g.pos[o.token].theta); return `translate(${x},${y})`; })
      .on("focus", (ev, o) => { st.focusIdx = g.pos[o.token].i; setHover(o.token); })
      .on("blur", () => setHover(null))
      .on("click", (ev, o) => toggleSelect(o.token))
      .on("keydown", onKey);
    nodeSel.append("circle").attr("class", "gx-node__halo").attr("r", 11);
    nodeSel.append("circle").attr("class", "gx-node__dot");

    labelSel = gRoot.append("g").attr("class", "gx-labels").selectAll("text").data(order).join("text")
      .attr("class", "gx-label")
      .attr("transform", (o) => {
        const th = g.pos[o.token].theta;
        const deg = (th * 180) / Math.PI;
        const [x, y] = P(g.rLabel, th);
        const flip = Math.cos(th) < 0;
        return `translate(${x},${y}) rotate(${flip ? deg + 180 : deg})`;
      })
      .attr("text-anchor", (o) => (Math.cos(g.pos[o.token].theta) < 0 ? "end" : "start"))
      .attr("dy", "0.35em")
      .attr("display", g.showLabels ? null : "none")
      .text((o) => (o.token.length > 19 ? `${o.token.slice(0, 18)}…` : o.token));
    labelSel.append("title").text((o) => o.token);

    centre = gRoot.append("g").attr("class", "gx-centre").attr("pointer-events", "none");
    centre.append("text").attr("class", "gx-centre__kicker mono").attr("y", -30).attr("text-anchor", "middle");
    centre.append("text").attr("class", "gx-centre__value").attr("y", 6).attr("text-anchor", "middle");
    centre.append("text").attr("class", "gx-centre__sub mono").attr("y", 28).attr("text-anchor", "middle");
  }

  function updateSvg() {
    const g = st.geo, S = st.shown;
    if (!g || !S || !nodeSel) return;
    const f = focusToken();
    const rScale = d3.scaleSqrt().domain([0, S.maxN]).range([1.6, 7.5 * Math.min(1.25, g.R / 300)]);
    nodeSel.each(function (o) {
      const L = S.labels[o.token];
      const low = L.low || L.share == null;
      const col = low ? LOW_SAMPLE : divergeColor(L.share - S.overallShare);
      const em = emphasis(o.token, o.group);
      const node = d3.select(this)
        .classed("is-low", low).classed("is-focus", o.token === f).classed("is-selected", o.token === st.selected)
        .attr("opacity", 0.25 + 0.75 * em)
        .attr("aria-pressed", String(o.token === st.selected))
        .attr("aria-label", `${o.token} (${o.group}): ${fmtInt(totalsFor(o.token).n)} games in filter, ` +
          `${totalsFor(o.token).share == null ? "no games" : fmtPct(totalsFor(o.token).share) + " Popular"}${low ? ", low sample" : ""}`);
      node.select(".gx-node__dot").attr("r", rScale(L.n)).attr("fill", low ? "none" : col).attr("stroke", low ? LOW_SAMPLE : null);
    });
    labelSel.classed("is-focus", (o) => o.token === f)
      .attr("opacity", (o) => 0.35 + 0.65 * emphasis(o.token, o.group))
      // Compact (mobile) layout: no radial text at all; the selection is shown in the readout panel instead.
      .attr("display", g.showLabels ? null : "none");
    modelSel.attr("display", st.layers.model ? null : "none")
      .attr("opacity", (o) => 0.25 + 0.75 * emphasis(o.token, o.group));

    scaleSel.selectAll("text").data(st.scaleTicks ?? []).join("text")
      .attr("class", "gx-scale__label mono").attr("text-anchor", "middle")
      .attr("x", 0).attr("y", (d) => -d.r - 3).text((d) => `${fmtInt(d.v)}`);

    const c = centre;
    if (f) {
      const t = totalsFor(f);
      c.select(".gx-centre__kicker").text(g.showLabels ? g.pos[f].group.toUpperCase() : "GAMES");
      c.select(".gx-centre__value").text(fmtInt(t.n)).attr("class", "gx-centre__value is-label");
      c.select(".gx-centre__sub").text(t.share == null ? "NO GAMES IN FILTER"
        : g.showLabels ? `${f.toUpperCase()} · ${fmtPct(t.share)} POPULAR` : `${fmtPct(t.share)} POPULAR`);
    } else {
      c.select(".gx-centre__kicker").text(g.showLabels ? "GAMES IN FILTER" : "GAMES");
      c.select(".gx-centre__value").text(fmtInt(S.overallN)).attr("class", "gx-centre__value");
      c.select(".gx-centre__sub").text(`${fmtPct(S.overallShare)} POPULAR`);
    }
  }
  // Exact (non-tweened) numbers for text and ARIA labels.
  const totalsFor = (t) => ({ n: st.target.labels[t].n, share: st.target.labels[t].share });

  function render() { drawLines(); updateSvg(); }

  // ---------------- interaction ----------------
  function setHover(t) {
    if (st.hover === t) return;
    st.hover = t;
    render();
    onFocus(focusToken());
  }
  function toggleSelect(t) {
    st.selected = st.selected === t ? null : t;
    if (t) st.focusIdx = st.geo.pos[t].i;
    nodeSel?.attr("tabindex", (o, i) => (i === st.focusIdx ? 0 : -1));
    render();
    onSelect(st.selected);
    onFocus(focusToken());
  }
  function onKey(ev, o) {
    const n = order.length;
    let i = st.geo.pos[o.token].i;
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") i = (i + 1) % n;
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") i = (i - 1 + n) % n;
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggleSelect(o.token); return; }
    else if (ev.key === "Escape") { st.selected = null; render(); onSelect(null); onFocus(focusToken()); return; }
    else return;
    ev.preventDefault();
    st.focusIdx = i;
    nodeSel.attr("tabindex", (_, k) => (k === i ? 0 : -1));
    nodeSel.filter((_, k) => k === i).node().focus();
  }

  // ---------------- tween ----------------
  function animateTo(target, ms) {
    st.tween?.stop();
    const from = st.shown ?? zeroState(target);
    st.target = target;
    if (!ms || reducedMotion()) { st.shown = target; render(); return; }
    const ease = d3.easeCubicInOut;
    st.tween = d3.timer((el) => {
      const t = Math.min(1, el / ms);
      st.shown = mix(from, target, ease(t));
      render();
      if (t >= 1) st.tween.stop();
    });
  }

  // ---------------- decorative dust ----------------
  let particles = [];
  function seedDust() {
    const g = st.geo;
    const rnd = d3.randomLcg(42);                         // deterministic: identical every visit
    const cols = ["#FF7835", "#EAC18A", "#F28AA6", "#D7263D", "#E8EDF5"];
    particles = d3.range(Math.round(g.size * 0.32)).map(() => ({
      r: g.R * (0.15 + 1.25 * Math.sqrt(rnd())), th: rnd() * TAU, w: (rnd() - 0.5) * 0.00045,
      s: 0.4 + rnd() * 1.1, a: 0.08 + rnd() * 0.3, ph: rnd() * TAU, col: cols[Math.floor(rnd() * cols.length)],
    }));
  }
  function drawDust(time = 0) {
    const g = st.geo;
    if (!g) return;
    const ctx = dust.getContext("2d");
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.clearRect(0, 0, g.size, g.size);
    ctx.translate(g.c, g.c);
    for (const p of particles) {
      const th = p.th + p.w * time;
      const tw = 0.6 + 0.4 * Math.sin(p.ph + time * 0.0012);
      ctx.beginPath();
      ctx.arc(Math.cos(th) * p.r, Math.sin(th) * p.r, p.s, 0, TAU);
      ctx.fillStyle = rgba(p.col, p.a * tw);
      ctx.fill();
    }
  }
  function startDust() {
    st.dustTimer?.stop();
    drawDust(0);
    if (reducedMotion()) return;
    let last = 0;
    st.dustTimer = d3.timer((el) => {
      if (!st.visible || document.hidden || el - last < 40) return;   // ~25 fps, paused when hidden
      last = el;
      drawDust(el);
    });
  }
  new IntersectionObserver((entries) => { st.visible = entries[0].isIntersecting; }).observe(stage);

  // ---------------- sizing ----------------
  function resize() {
    const w = Math.floor(Math.min(host.clientWidth, 900));
    if (!w || w === st.size) return;
    st.size = w;
    st.dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const cv of [dust, lines]) {
      cv.width = Math.round(w * st.dpr); cv.height = Math.round(w * st.dpr);
      cv.style.width = `${w}px`; cv.style.height = `${w}px`;
    }
    stage.style.width = `${w}px`; stage.style.height = `${w}px`;
    st.geo = geometry(w);
    buildSvg();
    seedDust();
    startDust();
    render();
  }
  new ResizeObserver(() => resize()).observe(host);

  // ---------------- public API ----------------
  return {
    update(stats, { links, layers, groupFocus, animate = true } = {}) {
      if (links) st.links = links;
      if (layers) st.layers = { ...st.layers, ...layers };
      if (groupFocus !== undefined) st.groupFocus = groupFocus;
      if (!st.size) resize();
      animateTo(toState(stats), animate ? (st.shown ? 750 : 1400) : 0);
    },
    redraw() { render(); },
    select(token) { st.selected = token; render(); onFocus(focusToken()); },
    get selected() { return st.selected; },
  };
}
