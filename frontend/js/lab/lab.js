// 02 Prediction Lab: builds the form from the server's field specs, sends inputs to /api/predict,
// and renders the result. The server's validate() is the single source of truth for input rules.
import { predict } from "../api.js";
import { fmtPct, fmtInt, fmtBucket, fmtPrice, fieldForError } from "../format.js";
import { EXAMPLES } from "./examples.js";
import { renderDial } from "../viz/dial.js";
import { renderSensitivity } from "../viz/sensitivity.js";
import { renderHistory } from "../viz/history.js";
import { renderRadar } from "../viz/radar.js";

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const PLATFORMS = [["windows", "Windows"], ["mac", "macOS"], ["linux", "Linux"]];
const DEFAULTS = { price: "9.99", release_year: "2024", required_age: 0, dlc_count: "", achievements: "",
  n_languages: "1", windows: true, mac: false, linux: false, labels: [] };
const GROUP_NAMES = { "Genres": "Genres", "Store features": "Store features", "Descriptive tags": "Tags" };

export function initLab(boot) {
  const form = $("#lab-form");
  const state = { labels: new Set(), platforms: { windows: true, mac: false, linux: false },
                  tab: "Genres", filter: "", last: null };
  const fields = boot.fields;
  const groups = boot.label_groups;

  // ---------- numeric fields ----------
  for (const [name, spec] of Object.entries(fields)) {
    const host = form.querySelector(`[data-field="${name}"]`);
    if (!host) continue;
    const id = `f-${name}`;
    const label = el("label", "field__label");
    label.htmlFor = id;
    label.append(el("span", null, spec.label.replace(/ \(USD\)$/, "")));
    if (!spec.required) label.append(el("span", "field__opt", "optional"));

    let input;
    if (name === "required_age") {
      input = el("select", "input");
      for (const v of boot.required_age_values) {
        const o = el("option", null, v === 0 ? "0 · no age gate" : `${v}+`);
        o.value = String(v);
        input.append(o);
      }
    } else {
      input = el("input", "input");
      input.type = "text";
      input.inputMode = spec.whole_number ? "numeric" : "decimal";
      input.autocomplete = "off";
      input.spellcheck = false;
      if (!spec.required) input.placeholder = `blank = median (${fmtInt(boot.medians[name])})`;
    }
    input.id = id;
    input.name = name;
    const err = el("p", "field__error");
    err.id = `err-${name}`;
    err.hidden = true;
    const help = el("p", "field__help", shortHelp(name, spec));
    help.id = `help-${name}`;
    input.setAttribute("aria-describedby", `help-${name} err-${name}`);

    if (name === "price") {
      const wrap = el("div", "input-affix");
      wrap.append(el("span", "input-affix__pre", "$"), input);
      host.append(label, wrap, help, err);
    } else {
      host.append(label, input, help, err);
    }
  }

  // ---------- platforms ----------
  const plat = $("#platforms");
  for (const [key, name] of PLATFORMS) {
    const b = el("button", "toggle");
    b.type = "button";
    b.dataset.platform = key;
    b.append(el("span", "toggle__box"), el("span", null, name));
    b.addEventListener("click", () => { state.platforms[key] = !state.platforms[key]; syncPlatforms(); });
    plat.append(b);
  }
  const syncPlatforms = () => plat.querySelectorAll(".toggle").forEach((b) =>
    b.setAttribute("aria-pressed", String(state.platforms[b.dataset.platform])));

  // ---------- labels: tabs + chips ----------
  const tabs = $("#label-tabs");
  for (const g of Object.keys(groups)) {
    const t = el("button", "tab");
    t.type = "button";
    t.setAttribute("role", "tab");
    t.dataset.group = g;
    t.append(el("span", null, GROUP_NAMES[g] ?? g), el("span", "tab__n", String(groups[g].length)));
    t.addEventListener("click", () => { state.tab = g; renderChips(); });
    tabs.append(t);
  }
  const chips = $("#label-chips");
  const renderChips = () => {
    tabs.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.group === state.tab)));
    const q = state.filter.trim().toLowerCase();
    const list = q
      ? Object.values(groups).flat().filter((tok) => tok.toLowerCase().includes(q))
      : groups[state.tab];
    chips.replaceChildren();
    if (!list.length) { chips.append(el("p", "chips__empty", "No label matches that filter.")); return; }
    for (const tok of list) {
      const c = el("button", "chip");
      c.type = "button";
      c.setAttribute("aria-pressed", String(state.labels.has(tok)));
      c.append(el("span", "chip__dot"), el("span", null, tok));
      c.addEventListener("click", () => {
        state.labels.has(tok) ? state.labels.delete(tok) : state.labels.add(tok);
        c.setAttribute("aria-pressed", String(state.labels.has(tok)));
        syncCount();
      });
      chips.append(c);
    }
  };
  const syncCount = () => {
    $("#label-count").textContent = `${state.labels.size} / ${boot.vocabulary.length}`;
    tabs.querySelectorAll(".tab").forEach((t) => {
      const n = groups[t.dataset.group].filter((x) => state.labels.has(x)).length;
      t.querySelector(".tab__n").textContent = n ? `${n}/${groups[t.dataset.group].length}` : String(groups[t.dataset.group].length);
    });
  };
  $("#label-search").addEventListener("input", (e) => { state.filter = e.target.value; renderChips(); });
  $("#label-clear").addEventListener("click", () => { state.labels.clear(); renderChips(); syncCount(); });

  // ---------- examples ----------
  const exHost = $("#examples");
  for (const ex of EXAMPLES) {
    const b = el("button", "example");
    b.type = "button";
    b.append(el("span", "example__name", ex.name), el("span", "example__meta", ex.meta));
    b.addEventListener("click", () => { setValues(ex.values); submit(); });
    exHost.append(b);
  }

  // ---------- values ----------
  function setValues(v) {
    for (const name of Object.keys(fields)) {
      const input = form.elements.namedItem(name);
      if (input) input.value = v[name] ?? "";
    }
    for (const [k] of PLATFORMS) state.platforms[k] = Boolean(v[k]);
    state.labels = new Set(v.labels || []);
    state.filter = "";
    $("#label-search").value = "";
    syncPlatforms(); renderChips(); syncCount(); clearErrors();
  }

  function payload() {
    const p = {};
    for (const name of Object.keys(fields)) {
      const input = form.elements.namedItem(name);
      p[name] = name === "required_age" ? Number(input.value) : input.value.trim();
    }
    Object.assign(p, state.platforms);
    p.labels = boot.vocabulary.filter((t) => state.labels.has(t));   // exact tokens, model order
    return p;
  }

  // ---------- errors ----------
  function clearErrors() {
    form.querySelectorAll(".field__error").forEach((e) => { e.hidden = true; e.textContent = ""; });
    form.querySelectorAll("[aria-invalid]").forEach((i) => i.removeAttribute("aria-invalid"));
  }
  function showErrors(errors) {
    clearErrors();
    let first = null;
    for (const msg of errors) {
      const f = fieldForError(msg, fields);
      const target = f && $(`#err-${f}`);
      if (target) {
        target.textContent = msg;
        target.hidden = false;
        const input = form.elements.namedItem(f);
        if (input) { input.setAttribute("aria-invalid", "true"); first ??= input; }
      }
    }
    first?.focus();
  }

  // ---------- submit ----------
  const btn = $("#submit");
  const status = $("#form-status");
  async function submit() {
    btn.disabled = true;
    status.textContent = "Benchmarking…";
    try {
      const { status: code, body } = await predict(payload());
      if (code === 200 && body.ok) {
        clearErrors();
        state.last = body;
        status.textContent = `Result: ${body.label} (model score ${body.score.toFixed(2)})`;
        renderResult(boot, body);
        if (window.matchMedia("(max-width: 980px)").matches) $("#results").scrollIntoView({ block: "start" });
      } else {
        const errors = body.errors || ["Something went wrong."];
        showErrors(errors);
        renderErrors(errors);
        status.textContent = `${errors.length} input ${errors.length === 1 ? "issue" : "issues"} to fix`;
      }
    } catch {
      renderErrors(["The server could not be reached. Is the local server running?"]);
      status.textContent = "Connection problem";
    } finally {
      btn.disabled = false;
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });

  // ---------- initial state ----------
  setValues(DEFAULTS);
  renderEmpty(boot);

  // Deep links for demos: #lab/example/1 .. #lab/example/4 load and run a fictional example.
  const runExampleFromHash = () => {
    const m = window.location.hash.match(/^#lab\/example\/(\d+)$/);
    const ex = m && EXAMPLES[Number(m[1]) - 1];
    if (ex) { setValues(ex.values); submit(); }
  };
  window.addEventListener("hashchange", runExampleFromHash);
  runExampleFromHash();

  let resizeTimer;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => (state.last ? renderCharts(boot, state.last) : renderEmptyCharts(boot)), 120);
  }).observe($("#results"));
}

function shortHelp(name, spec) {
  const map = {
    price: "Price as stored in the dataset (collection time, not necessarily launch). 0 = free.",
    required_age: "Store age gate.",
    release_year: "Training data covers 1997–2025.",
    n_languages: "Interface languages listed (≥ 1).",
    dlc_count: "Downloadable content packs.",
    achievements: "Steam achievements.",
  };
  return map[name] ?? spec.help;
}

// ---------- result rendering ----------
function stat(value, label, sub, bar) {
  const s = el("div", "stat");
  s.append(el("span", "stat__value", value), el("span", "stat__label", label));
  if (sub) s.append(el("span", "stat__sub", sub));
  if (bar != null) {
    const b = el("span", "stat__bar");
    const i = document.createElement("i");
    i.style.transform = `scaleX(${Math.max(0, Math.min(1, bar))})`;
    b.append(i);
    s.append(b);
  }
  return s;
}

function renderFlanks(boot, r) {
  const left = $("#flank-left"), right = $("#flank-right");
  const ref = boot.reference_stats;
  const bucket = r ? ref.by_price_bucket.find((b) => b.bucket === r.price_bucket) : null;
  left.replaceChildren(
    stat(r ? String(r.labels_used.length) : "—", "Labels selected", `of ${boot.vocabulary.length} model labels`),
    stat(r ? fmtBucket(r.price_bucket) : "—", "Stored-price group", r ? `your price ${fmtPrice(r.price)}` : "historical bucket"),
  );
  right.replaceChildren(
    stat(bucket ? fmtPct(bucket.popular_share) : "—", "Popular in this price group",
      bucket ? `${fmtInt(bucket.n_games)} games · historical` : "historical data", bucket ? bucket.popular_share : 0),
    stat(fmtPct(ref.popular_share), "Popular across all games",
      `${fmtInt(ref.n_games ?? boot.model_info.cleaned_rows)} games · historical`, ref.popular_share),
  );
}

function notice(kind, icon, title, items) {
  const n = el("div", `notice notice--${kind}`);
  n.setAttribute("role", kind === "error" ? "alert" : "note");
  const body = el("div");
  body.append(el("strong", null, title));
  if (items?.length) {
    const ul = el("ul");
    items.forEach((t) => ul.append(el("li", null, t)));
    body.append(ul);
  }
  n.append(el("span", "notice__icon", icon), body);
  return n;
}

const PRETTY = { dlc_count: "Number of DLCs", achievements: "Achievements", price: "Store price",
  release_year: "Release year", n_languages: "Languages", required_age: "Age rating" };

function renderResult(boot, r) {
  const hero = document.querySelector(".result-hero");
  hero.dataset.state = r.class === 1 ? "popular" : "not-popular";
  renderDial($("#dial"), r);
  renderFlanks(boot, r);

  const notices = $("#notices");
  notices.replaceChildren();
  if (Object.keys(r.imputed).length) {
    notices.append(notice("info", "i", "Missing values were filled with the training median (pipeline imputation):",
      Object.entries(r.imputed).map(([k, v]) => `${PRETTY[k] ?? k}: treated as ${v}`)));
  }
  if (r.warnings.length) {
    notices.append(notice("warn", "!", "Unusual inputs, so the result is less reliable:", r.warnings));
  }
  renderCharts(boot, r);
}

function renderCharts(boot, r) {
  renderSensitivity($("#chart-sensitivity"), {
    prices: r.sensitivity.prices, scores: r.sensitivity.scores,
    userPrice: r.price, userScore: r.score, p99: r.sensitivity.p99_price,
  });
  renderRadar($("#chart-radar"), r.profile);
  renderHistory($("#chart-history"), boot.reference_stats.by_price_bucket, boot.reference_stats.popular_share, r.price_bucket);
}

function renderEmptyCharts(boot) {
  renderSensitivity($("#chart-sensitivity"), null);
  renderRadar($("#chart-radar"), null);
  renderHistory($("#chart-history"), boot.reference_stats.by_price_bucket, boot.reference_stats.popular_share, null);
}

function renderEmpty(boot) {
  delete document.querySelector(".result-hero").dataset.state;
  renderDial($("#dial"), null);
  renderFlanks(boot, null);
  $("#notices").replaceChildren();
  renderEmptyCharts(boot);
}

function renderErrors(errors) {
  const notices = $("#notices");
  notices.replaceChildren(notice("error", "×", "No prediction was made. Please fix:", errors));
}
