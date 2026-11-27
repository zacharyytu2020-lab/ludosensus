// Hash-based navigation between the four sections (#overview, #lab, #explorer, #method).
// Sub-paths are deep links: #method/confusion scrolls to that panel, #lab/example/2 runs an example.

const ROUTES = ["overview", "lab", "explorer", "method"];
const TITLES = {
  overview: "Overview",
  lab: "Prediction Lab",
  explorer: "Data Explorer",
  method: "Model & Methodology",
};

export function parseHash() {
  const [route, ...rest] = window.location.hash.replace(/^#/, "").split("/");
  return { route: ROUTES.includes(route) ? route : "overview", sub: rest.join("/") };
}

export function initRouter(onChange = () => {}) {
  let first = true;
  let lastRoute = null;
  const apply = () => {
    const { route, sub } = parseHash();
    document.querySelectorAll("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== route; });
    document.querySelectorAll("[data-route]").forEach((a) => {
      if (a.dataset.route === route) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    document.title = `${TITLES[route]} · LudoSensus`;
    const changedView = route !== lastRoute;
    if (!first && changedView && !sub) {
      window.scrollTo({ top: 0 });
      document.querySelector(`[data-view="${route}"] .view-title`)?.focus({ preventScroll: true });
    }
    first = false;
    lastRoute = route;
    onChange(route, sub);
  };
  window.addEventListener("hashchange", apply);
  apply();
}
