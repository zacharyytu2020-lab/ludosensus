// Mobile hamburger menu (shown only at ≤ 760 px via CSS). The active page is marked by the router,
// which sets aria-current on every [data-route] link, including these.

export function initMenu() {
  const btn = document.getElementById("menu-btn");
  const menu = document.getElementById("mobile-menu");
  if (!btn || !menu) return;

  const isOpen = () => btn.getAttribute("aria-expanded") === "true";
  const open = () => {
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-label", "Close menu");
    (menu.querySelector('[aria-current="page"]') ?? menu.querySelector("a"))?.focus();
  };
  const close = (returnFocus = false) => {
    if (!isOpen()) return;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Open menu");
    if (returnFocus) btn.focus();
  };

  btn.addEventListener("click", () => (isOpen() ? close(true) : open()));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });   // close after choosing a page
  window.addEventListener("hashchange", () => close());
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) close(true); });
  document.addEventListener("pointerdown", (e) => {
    if (isOpen() && !menu.contains(e.target) && !btn.contains(e.target)) close();
  });
  // If the window grows to desktop width while open, reset the state.
  window.matchMedia("(min-width: 761px)").addEventListener("change", (e) => { if (e.matches) close(); });
}
