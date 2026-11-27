// Real-browser check of the running site via the Chrome DevTools Protocol (no npm packages).
//
// Usage (server must be running on 127.0.0.1:7860):
//   node tests/browser_check.mjs <output-dir> [chrome-path]
//
// For each scenario it records: every network request (to prove there are no third-party
// requests), console errors and uncaught exceptions, horizontal overflow (page wider than the
// viewport, with the offending elements), whether a result rendered, and a full-page screenshot.
// Exit status: 0 = all checks passed, 1 = at least one check failed.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const OUT = process.argv[2] ?? "browser-check";
const CHROME = process.argv[3] ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.LUDO_BASE ?? "http://127.0.0.1:7860";
const PORT = 9333;
mkdirSync(OUT, { recursive: true });

const SCENARIOS = [
  { name: "lab-desktop-example1", url: "/#lab/example/1", w: 1440, h: 900, expect: "result" },
  { name: "lab-desktop-example4", url: "/#lab/example/4", w: 1440, h: 900, expect: "result" },
  { name: "lab-mobile-example2", url: "/#lab/example/2", w: 390, h: 844, mobile: true, expect: "result" },
  { name: "lab-mobile-form", url: "/#lab", w: 390, h: 844, mobile: true },
  { name: "lab-tablet-example3", url: "/#lab/example/3", w: 820, h: 1180, mobile: true, expect: "result" },
  { name: "overview-desktop", url: "/#overview", w: 1440, h: 900, expectSel: "#overview-root [data-kpi]" },
  { name: "overview-tablet", url: "/#overview", w: 820, h: 1180, mobile: true, expectSel: "#overview-root [data-kpi]" },
  { name: "overview-mobile", url: "/#overview", w: 390, h: 844, mobile: true, expectSel: "#overview-root [data-kpi]" },
  { name: "overview-motion", url: "/", w: 1440, h: 900, expectSel: "#overview-root [data-kpi]", motion: true, fps: true },
  { name: "method-desktop", url: "/#method", w: 1440, h: 900, expectSel: "#m-confusion svg" },
  { name: "method-mobile", url: "/#method", w: 390, h: 844, mobile: true, expectSel: "#m-confusion svg" },
  { name: "explorer-desktop", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 3500 },
  { name: "explorer-pinned", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 3500,
    action: "document.querySelectorAll('.gx-node')[47].dispatchEvent(new MouseEvent('click', {bubbles: true}))" },
  { name: "explorer-filtered", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 3500,
    action: "[...document.querySelectorAll('.seg__btn')].find(b => b.textContent === 'Free').click()" },
  { name: "explorer-table", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 2500,
    action: "[...document.querySelectorAll('.seg__btn')].find(b => b.textContent === 'Table view').click()" },
  { name: "explorer-mobile", url: "/#explorer", w: 390, h: 844, mobile: true, expectSel: ".ex-tablegrid", wait: 3500, tableDefault: true },
  { name: "method-deeplink", url: "/#method/confusion", w: 1440, h: 900, expectSel: "#m-confusion svg", deep: "confusion" },
  { name: "method-deeplink-mobile", url: "/#method/leakage", w: 390, h: 844, mobile: true, expectSel: "#m-leakage", deep: "leakage" },
  { name: "lab-invalid-input", url: "/#lab", w: 1440, h: 900, expectSel: "#f-price",
    action: "document.querySelector('#f-price').value='-5'; document.querySelector('#f-n_languages').value='0'; document.querySelector('#submit').click()" },
  { name: "explorer-keyboard", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 2500,
    action: "const n=document.querySelector('.gx-node[tabindex=\"0\"]'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))" },
  { name: "explorer-empty-filter", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", wait: 2500,
    action: "const s=document.querySelectorAll('.ex-years select'); s[0].value='0'; s[1].value='0'; s[1].dispatchEvent(new Event('change')); [...document.querySelectorAll('.seg__btn')].find(b=>b.textContent==='$40+').click()" },
  { name: "explorer-motion", url: "/#explorer", w: 1440, h: 900, expectSel: ".gx-node", motion: true, fps: true },
  { name: "footer-to-classic", url: "/#overview", w: 1440, h: 900, expectSel: "a.footer__classic",
    action: "document.querySelector('a.footer__classic').click()", wait: 6000, classicNav: true },
  ...[320, 375, 390, 430].map((w) => ({ name: `explorer-phone-${w}`, url: "/#explorer", w, h: 844, mobile: true,
    expectSel: ".ex-tablegrid", wait: 3000, compact: true, action: "[...document.querySelectorAll('.seg__btn')].find(b=>b.textContent==='Galaxy').click(); setTimeout(()=>{const i=document.querySelector('.gx-picker input'); i.value='Puzzle'; i.dispatchEvent(new Event('input',{bubbles:true}))},500)" })),
  { name: "menu-phone-390", url: "/#overview", w: 390, h: 844, mobile: true, expectSel: "#menu-btn", menu: true,
    action: "document.querySelector('#menu-btn').click(); window.__menuOpen = { expanded: document.querySelector('#menu-btn').getAttribute('aria-expanded'), visible: !document.querySelector('#mobile-menu').hidden, current: document.querySelector('#mobile-menu [aria-current=page]')?.textContent, focus: document.activeElement?.textContent }; [...document.querySelectorAll('#mobile-menu a')].find(a => a.textContent.includes('Data Explorer')).click()" },
  { name: "menu-phone-escape", url: "/#lab", w: 320, h: 700, mobile: true, expectSel: "#menu-btn", menuEsc: true,
    action: "document.querySelector('#menu-btn').click(); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))" },
  { name: "nav-desktop-1440", url: "/#method", w: 1440, h: 900, expectSel: ".nav", navDesk: true },
  { name: "nav-desktop-1920", url: "/#explorer", w: 1920, h: 1000, expectSel: ".nav", navDesk: true },
  { name: "nav-tablet-820", url: "/#lab", w: 820, h: 1180, mobile: true, expectSel: ".nav", navDesk: true },
  { name: "classic-fallback", url: "/classic/", w: 1280, h: 900, classic: true },
  { name: "classic-back-link", url: "/classic/", w: 1280, h: 900, classic: true, wait: 6000,
    action: "[...document.querySelectorAll('a')].find(a => a.textContent.includes('Back to LudoSensus')).click()" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Optional: LUDO_ONLY=name1,name2 runs only those scenarios (quick checks).
const ONLY = process.env.LUDO_ONLY ? new Set(process.env.LUDO_ONLY.split(",")) : null;

async function waitForJson(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return r.json(); } catch {}
    await sleep(250);
  }
  throw new Error(`Chrome DevTools endpoint not reachable: ${url}`);
}

const profile = mkdtempSync(join(tmpdir(), "ludo-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "about:blank"],
  { stdio: "ignore" });

let ws, nextId = 1;
const pending = new Map();
const events = [];
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

const report = { base: BASE, scenarios: [], passed: true };
try {
  await waitForJson(`http://127.0.0.1:${PORT}/json/version`);
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    } else if (msg.method) events.push(msg);
  };
  await send("Network.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  for (const sc of SCENARIOS.filter((x) => !ONLY || ONLY.has(x.name))) {
    events.length = 0;
    await send("Emulation.setDeviceMetricsOverride", { width: sc.w, height: sc.h, deviceScaleFactor: sc.mobile ? 2 : 1, mobile: !!sc.mobile });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: sc.motion ? "no-preference" : "reduce" }] });
    await send("Page.navigate", { url: "about:blank" });
    await sleep(200);
    events.length = 0;
    await send("Page.navigate", { url: BASE + sc.url });
    await sleep(sc.classic ? 4000 : 2500);
    if (sc.expectSel) {
      for (let i = 0; i < 40; i++) {
        const r = await send("Runtime.evaluate", { expression: `!!document.querySelector(${JSON.stringify(sc.expectSel)})`, returnByValue: true });
        if (r.result.value) break;
        await sleep(250);
      }
    }
    if (sc.action) {
      await send("Runtime.evaluate", { expression: `(() => { ${sc.action} })()` });
      await sleep(1200);
    }
    if (sc.deep) await sleep(800);
    if (sc.wait) await sleep(sc.wait - 2500 > 0 ? sc.wait - 2500 : 0);
    let fps = null;
    if (sc.fps) {
      const r = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `new Promise((res) => {
        let n = 0; const t0 = performance.now();
        const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
        requestAnimationFrame(tick); })` });
      fps = Math.round(r.result.value);
    }
    if (sc.expect === "result") {
      for (let i = 0; i < 40; i++) {
        const r = await send("Runtime.evaluate", { expression: "!!document.querySelector('.result-hero[data-state]')", returnByValue: true });
        if (r.result.value) break;
        await sleep(250);
      }
      await send("Runtime.evaluate", { expression: "window.scrollTo(0,0)" });
      await sleep(400);
    }
    const metrics = await send("Runtime.evaluate", { returnByValue: true, expression: `(() => {
      const vw = document.documentElement.clientWidth;
      const wide = [...document.querySelectorAll('body *')].filter(e => {
        const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 0.5);
      }).filter(e => !e.closest('.tooltip')).slice(0, 8).map(e =>
        e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '') +
        ' right=' + Math.round(e.getBoundingClientRect().right));
      return {
        viewport: vw, scrollWidth: document.documentElement.scrollWidth, overflowing: wide,
        result: document.querySelector('.result-hero')?.dataset.state ?? null,
        found: ${JSON.stringify(sc.expectSel ?? null)} ? !!document.querySelector(${JSON.stringify(sc.expectSel ?? "body")}) : null,
        panelTitle: document.querySelector('.px-title')?.textContent ?? null,
        kpis: [...document.querySelectorAll('[data-kpi]')].map(k => k.dataset.kpi + '=' + k.querySelector('.ov-kpi__value').textContent),
        location: location.pathname + location.hash,
        errorShown: !!document.querySelector('#notices .notice--error'),
        fieldErrors: [...document.querySelectorAll('.field__error:not([hidden])')].map(e => e.textContent),
        activeLabel: document.activeElement?.getAttribute?.('aria-label') ?? null,
        summary: document.querySelector('.ex-summary')?.textContent ?? null,
        rankTitle: [...document.querySelectorAll('.ex-charts .chart-title')].map(t => t.textContent).at(-1) ?? null,
        deep: ${JSON.stringify(sc.deep ?? null)} ? (() => { const t = document.querySelector('#m-' + ${JSON.stringify(sc.deep ?? "")} + ' .chart-title'); const nav = document.querySelector('.subnav');
          return t && nav ? { headingTop: Math.round(t.getBoundingClientRect().top), navBottom: Math.round(nav.getBoundingClientRect().bottom) } : null; })() : null,
        backLink: [...document.querySelectorAll('a')].filter(a => a.textContent.includes('Back to LudoSensus')).map(a => a.getAttribute('href')),
        footerClassic: document.querySelector('a.footer__classic')?.getAttribute('href') ?? null,
        // basic accessibility: every visible control has an accessible name; one visible h1 per page
        unnamed: [...document.querySelectorAll('button, a[href], input, select, [role="button"]')].filter(e => {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('[hidden]')) return false;
          const lab = e.id && document.querySelector('label[for="' + e.id + '"]');
          return !(e.getAttribute('aria-label') || e.textContent.trim() || lab || e.getAttribute('title') || e.getAttribute('aria-labelledby'));
        }).map(e => e.outerHTML.slice(0, 80)),
        visibleRadial: [...document.querySelectorAll('.gx-label')].filter(e => e.getAttribute('display') !== 'none').length,
        groupNames: document.querySelectorAll('.gx-group').length,
        readout: document.querySelector('.gx-readout')?.innerText ?? null,
        textOutside: (() => { const st = document.querySelector('.galaxy__stage'); if (!st) return null; const b = st.getBoundingClientRect();
          return [...document.querySelectorAll('.galaxy__svg text')].filter(t => t.getAttribute('display') !== 'none' && t.closest('[display="none"]') === null)
            .map(t => t.getBoundingClientRect()).filter(r => r.width && (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1)).length; })(),
        menuOpen: window.__menuOpen ?? null,
        menuState: { expanded: document.querySelector('#menu-btn')?.getAttribute('aria-expanded'), hidden: document.querySelector('#mobile-menu')?.hidden,
          btnVisible: !!document.querySelector('#menu-btn')?.getBoundingClientRect().width, focus: document.activeElement?.id ?? null },
        nav: (() => { const n = document.querySelector('.nav'); if (!n || !n.getBoundingClientRect().width) return null; const r = n.getBoundingClientRect();
          const brand = document.querySelector('.brand').getBoundingClientRect(); const links = [...n.querySelectorAll('a')].map(a => a.getBoundingClientRect());
          return { rightGap: Math.round(window.innerWidth - r.right), gapToBrand: Math.round(r.left - brand.right), linkGaps: links.slice(1).map((l, i) => Math.round(l.left - links[i].right)) }; })(),
        galaxyHidden: document.querySelector('#galaxy')?.hidden ?? null,
        tableRows: document.querySelectorAll('.ex-tablegrid tbody tr').length,
        h1Visible: [...document.querySelectorAll('h1')].filter(h => h.getBoundingClientRect().height > 0).length,
        score: document.querySelector('#dial .score')?.textContent ?? null,
        title: document.title,
      };
    })()` });
    const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(join(OUT, `${sc.name}.png`), Buffer.from(shot.data, "base64"));

    const requests = events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => e.params.request.url);
    // data: and blob: URLs are inline content created by the page itself, not network hosts.
    const network = requests.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:"));
    const origins = [...new Set(network.map((u) => { try { return new URL(u).origin; } catch { return u.slice(0, 40); } }))];
    const thirdParty = origins.filter((o) => o !== BASE);
    const errors = [
      ...events.filter((e) => e.method === "Runtime.exceptionThrown").map((e) => e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text),
      ...events.filter((e) => e.method === "Log.entryAdded" && e.params.entry.level === "error").map((e) => `${e.params.entry.text} ${e.params.entry.url ?? ""}`),
      ...events.filter((e) => e.method === "Runtime.consoleAPICalled" && e.params.type === "error").map((e) => e.params.args.map((a) => a.value ?? a.description).join(" ")),
    ];
    const m = metrics.result.value;
    // A 422 from /api/predict is the intended validation response (shown to the user), which Chrome
    // logs as a failed resource. It is recorded separately and not counted as a JavaScript error.
    const expected422 = errors.filter((e) => /status of 422/.test(e) && /\/api\/predict/.test(e));
    const realErrors = errors.filter((e) => !expected422.includes(e));
    const checks = {
      no_third_party_requests: thirdParty.length === 0,
      no_js_errors: sc.classic || sc.classicNav ? true : realErrors.length === 0,
      controls_have_names: sc.classic || sc.classicNav ? true : m.unnamed.length === 0,
      single_h1: sc.classic || sc.classicNav ? true : m.h1Visible === 1,
      no_horizontal_overflow: sc.classic || sc.classicNav ? true : m.scrollWidth <= m.viewport + 1,
      result_rendered: sc.expect === "result" ? m.result !== null : true,
      section_rendered: sc.expectSel ? m.found === true || !!sc.action : true,
      deep_link_heading_visible: sc.deep ? !!m.deep && m.deep.headingTop >= m.deep.navBottom : true,
      invalid_input_rejected: sc.name === "lab-invalid-input" ? m.errorShown && m.fieldErrors.length >= 2 : true,
      keyboard_moves_focus: sc.name === "explorer-keyboard" ? !!m.activeLabel && m.panelTitle !== "Each spoke is one label" : true,
      classic_reached: sc.classicNav ? m.location.startsWith("/classic") && m.backLink.length === 1 : true,
      compact_galaxy: sc.compact ? m.visibleRadial === 0 && m.groupNames === 0 && m.textOutside === 0 && /Puzzle/.test(m.readout ?? "") && /Popular/.test(m.readout ?? "") : true,
      table_default: sc.tableDefault ? m.galaxyHidden === true && m.tableRows === 60 : true,
      menu_works: sc.menu ? m.menuOpen?.expanded === "true" && m.menuOpen?.visible && m.menuOpen?.current?.includes("Overview") && m.location === "/#explorer" && m.menuState.expanded === "false" && m.menuState.hidden === true : true,
      menu_escape: sc.menuEsc ? m.menuState.expanded === "false" && m.menuState.hidden === true && m.menuState.focus === "menu-btn" : true,
      desktop_nav: sc.navDesk ? !!m.nav && !m.menuState.btnVisible && m.nav.rightGap <= 50 && m.nav.gapToBrand >= 48 && new Set(m.nav.linkGaps).size === 1 : true,
      back_link_works: sc.name === "classic-back-link" ? m.location === "/#overview" && m.kpis.length === 4 : true,
    };
    const ok = Object.values(checks).every(Boolean);
    report.passed &&= ok;
    report.scenarios.push({ ...sc, ok, checks, metrics: m, fps, expected422, request_count: requests.length, origins, thirdParty, errors });
    console.log(`${ok ? "PASS" : "FAIL"} ${sc.name.padEnd(22)} requests=${String(requests.length).padStart(3)} origins=${origins.join(",")} ` +
      `overflow=${m.scrollWidth}/${m.viewport} result=${m.result ?? "-"} score=${m.score ?? "-"} panel=${m.panelTitle ?? "-"}${fps ? ` fps≈${fps}` : ""} errors=${errors.length}`);
    if (!ok) console.log("   ", JSON.stringify({ checks, overflowing: m.overflowing, thirdParty, errors }).slice(0, 900));
  }
} catch (err) {
  report.passed = false;
  report.fatal = String(err);
  console.error("FATAL", err);
} finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(report.passed ? "ALL BROWSER CHECKS PASSED" : "BROWSER CHECKS FAILED");
  process.exit(report.passed ? 0 : 1);
}
