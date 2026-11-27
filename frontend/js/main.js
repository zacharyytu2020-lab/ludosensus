// Entry point: load site data once, start navigation, build each section the first time it is shown
// (charts need a visible container to measure their width).
import { getBootstrap } from "./api.js";
import { initRouter } from "./router.js";
import { initLab } from "./lab/lab.js";
import { initMethod } from "./sections/method.js";
import { initExplorer } from "./sections/explorer.js";
import { initOverview } from "./sections/overview.js";
import { initMenu } from "./menu.js";

const built = new Set();
const BUILDERS = { overview: initOverview, lab: initLab, method: initMethod, explorer: initExplorer };

function bindText(boot) {
  const binds = {
    licence: boot.site.licence_short ?? boot.site.licence_status,
    n_trees: String(boot.n_trees),
  };
  document.querySelectorAll("[data-bind]").forEach((n) => {
    if (binds[n.dataset.bind] != null) n.textContent = binds[n.dataset.bind];
  });
}

function fatal(message) {
  const main = document.getElementById("main");
  const box = document.createElement("div");
  box.className = "notice notice--error";
  box.setAttribute("role", "alert");
  box.textContent = message;
  main.prepend(box);
}

function ensureBuilt(route, boot) {
  if (built.has(route) || !BUILDERS[route]) return;
  built.add(route);
  try {
    BUILDERS[route](boot);
  } catch (err) {
    console.error(err);
    fatal(`This section could not be displayed (${err.message}). The classic view at /classic/ still works.`);
  }
}

async function start() {
  initMenu();
  if (!window.d3) { initRouter(); fatal("Chart library failed to load."); return; }
  let boot;
  try {
    boot = await getBootstrap();
  } catch (err) {
    document.getElementById("boot-status")?.remove();
    initRouter();
    fatal(`${err.message}. Please reload, or use the Classic View (technical fallback) at /classic/.`);
    return;
  }
  bindText(boot);
  document.getElementById("boot-status")?.remove();
  initRouter((route, sub) => {
    ensureBuilt(route, boot);
    if (route === "method" && sub) {
      requestAnimationFrame(() => document.getElementById(`m-${sub}`)?.scrollIntoView({ block: "start" }));
    }
  });
}

start();
