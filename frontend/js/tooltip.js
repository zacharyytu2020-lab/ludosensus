// One shared tooltip element for all charts. Content is set with textContent-based nodes (no HTML injection).

let tip;
function ensure() {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "tooltip";
    tip.setAttribute("role", "tooltip");
    document.body.appendChild(tip);
  }
  return tip;
}

/** lines: array of [text, muted?] pairs. */
export function showTip(event, lines) {
  const t = ensure();
  t.replaceChildren(...lines.map(([text, muted]) => {
    const d = document.createElement("div");
    d.textContent = text;
    if (muted) d.className = "tt-muted";
    return d;
  }));
  const pad = 14;
  const { innerWidth: w, innerHeight: h } = window;
  const r = t.getBoundingClientRect();
  let x = event.clientX + pad, y = event.clientY + pad;
  if (x + r.width > w - 8) x = event.clientX - r.width - pad;
  if (y + r.height > h - 8) y = event.clientY - r.height - pad;
  t.style.left = `${x}px`;
  t.style.top = `${y}px`;
  t.classList.add("is-on");
}

export function hideTip() { tip?.classList.remove("is-on"); }
