// Decorative particle sphere for the Overview hero (Canvas 2D, no libraries).
// It does NOT encode any data: particle count, colours and motion are purely visual.
// Animation pauses when off-screen or the tab is hidden, and is a single still frame
// when the user prefers reduced motion.

/** Evenly spread unit vectors on a sphere (Fibonacci lattice). Pure, so it can be unit-tested. */
export function fibonacciSphere(n) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    pts.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
  return pts;
}

/** Small deterministic PRNG so the sphere looks identical on every visit. */
export function lcg(seed = 7) {
  let s = seed >>> 0;
  return () => ((s = (1664525 * s + 1013904223) >>> 0) / 4294967296);
}

const PALETTE = [[255, 186, 80], [255, 128, 58], [240, 200, 140], [255, 156, 86], [255, 232, 190], [255, 210, 120]];

function sprite(rgb, size = 32) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${rgb.join(",")},1)`);
  grd.addColorStop(0.25, `rgba(${rgb.join(",")},0.55)`);
  grd.addColorStop(1, `rgba(${rgb.join(",")},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

export function createSphere(canvas, { reducedMotion = false } = {}) {
  const ctx = canvas.getContext("2d");
  const rnd = lcg(11);
  const sprites = PALETTE.map((c) => sprite(c));
  const hot = sprite([255, 244, 214]);

  // Shell particles (slightly jittered radius gives depth), plus a sparse outer halo.
  const shell = fibonacciSphere(3400).map((p) => {
    const k = 1 + (rnd() - 0.5) * 0.04;
    return { p: p.map((v) => v * k), c: Math.floor(rnd() * PALETTE.length), s: 0.38 + rnd() * 0.7, tw: rnd() * Math.PI * 2 };
  });
  // Dim inner shell: seen through the outer one, it gives the sphere volume.
  const inner = fibonacciSphere(900).map((p) => ({ p: p.map((v) => v * 0.78), c: 1, s: 0.35 + rnd() * 0.4, tw: rnd() * Math.PI * 2 }));
  const halo = fibonacciSphere(420).map((p) => {
    const k = 1.12 + rnd() * 0.55;
    return { p: p.map((v) => v * k), c: Math.floor(rnd() * PALETTE.length), s: 0.35 + rnd() * 0.6, tw: rnd() * Math.PI * 2 };
  });
  // Two thin orbital rings with travelling beads.
  const orbits = [
    { tilt: 1.15, spin: 0.35, r: 1.32, beads: 90, speed: 0.00011 },
    { tilt: -0.55, spin: 1.9, r: 1.55, beads: 60, speed: -0.00007 },
  ];

  const st = { w: 0, h: 0, dpr: 1, raf: 0, visible: true, mx: 0, my: 0, tx: 0, ty: 0 };
  const light = [-0.55, -0.6, 0.58];               // upper-left key light
  const norm = Math.hypot(...light);
  light.forEach((v, i) => (light[i] = v / norm));

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    st.dpr = Math.min(window.devicePixelRatio || 1, 2);
    st.w = r.width; st.h = r.height;
    canvas.width = Math.round(r.width * st.dpr);
    canvas.height = Math.round(r.height * st.dpr);
  }

  function draw(t) {
    const { w, h } = st;
    if (!w) return;
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const R = Math.min(w, h) * 0.34;
    const cx = w * 0.5, cy = h * 0.5;
    // gentle pointer parallax (eased)
    st.tx += (st.mx - st.tx) * 0.04;
    st.ty += (st.my - st.ty) * 0.04;
    const ay = t * 0.00009 + st.tx * 0.35;           // rotation around vertical axis
    const ax = -0.32 + st.ty * 0.2;                  // fixed tilt
    const cyA = Math.cos(ay), syA = Math.sin(ay), cxA = Math.cos(ax), sxA = Math.sin(ax);

    // inner light behind the sphere
    const g = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.3, 0, cx, cy, R * 1.5);
    g.addColorStop(0, "rgba(255,160,70,0.30)");
    g.addColorStop(0.45, "rgba(255,115,45,0.10)");
    g.addColorStop(1, "rgba(9,11,16,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = "lighter";
    const plot = (list, alphaBase, sizeMul) => {
      for (const q of list) {
        let [x, y, z] = q.p;
        let x1 = x * cyA + z * syA, z1 = -x * syA + z * cyA;            // rotate Y
        let y1 = y * cxA - z1 * sxA, z2 = y * sxA + z1 * cxA;            // rotate X
        const depth = (z2 + 1.7) / 3.4;                                    // 0 (back) … 1 (front)
        const persp = 1 / (1.9 - z2 * 0.45);
        const sx = cx + x1 * R * persp * 1.35, sy = cy + y1 * R * persp * 1.35;
        const lit = Math.max(0, x1 * light[0] + y1 * light[1] + z2 * light[2]);
        const twinkle = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(q.tw + t * 0.0016);
        const rim = Math.pow(1 - Math.abs(z2) / 1.05, 3) * 0.55;           // limb brightening
        const a = alphaBase * (0.14 + 0.86 * depth) * (0.5 + 1.15 * lit + rim) * twinkle;
        if (a < 0.01) continue;
        const s = q.s * sizeMul * (0.6 + depth * 1.25) * persp * 2.6;
        ctx.globalAlpha = Math.min(1, a);
        // front, key-lit particles use the hottest sprite: fine bright points like the reference
        const spr = lit > 0.72 && depth > 0.6 ? hot : sprites[q.c];
        ctx.drawImage(spr, sx - s * 2, sy - s * 2, s * 4, s * 4);
      }
    };
    plot(inner, 0.22, 0.9);
    plot(halo, 0.35, 0.9);
    plot(shell, 1, 1);

    // orbital rings
    for (const o of orbits) {
      const ct = Math.cos(o.tilt), stl = Math.sin(o.tilt), cs = Math.cos(o.spin), ss = Math.sin(o.spin);
      for (let i = 0; i < o.beads; i++) {
        const a = (i / o.beads) * Math.PI * 2 + t * o.speed;
        let x = Math.cos(a) * o.r, y = 0, z = Math.sin(a) * o.r;
        let y1 = y * ct - z * stl, z1 = y * stl + z * ct;
        let x2 = x * cs - y1 * ss, y2 = x * ss + y1 * cs;
        const persp = 1 / (1.9 - z1 * 0.45);
        const depth = (z1 + 1.7) / 3.4;
        ctx.globalAlpha = 0.08 + 0.32 * depth;
        const s = 1.3 * persp * 2;
        ctx.drawImage(sprites[2], cx + x2 * R * persp * 1.35 - s * 2, cy + y2 * R * persp * 1.35 - s * 2, s * 4, s * 4);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function loop(t) {
    st.raf = requestAnimationFrame(loop);
    if (!st.visible || document.hidden) return;
    draw(t);
  }

  const ro = new ResizeObserver(() => { resize(); if (reducedMotion) draw(0); });
  ro.observe(canvas);
  const io = new IntersectionObserver((e) => { st.visible = e[0].isIntersecting; });
  io.observe(canvas);
  const onMove = (ev) => {
    const r = canvas.getBoundingClientRect();
    st.mx = ((ev.clientX - r.left) / r.width - 0.5) * 2;
    st.my = ((ev.clientY - r.top) / r.height - 0.5) * 2;
  };
  resize();
  if (reducedMotion) {
    draw(0);
  } else {
    window.addEventListener("pointermove", onMove, { passive: true });
    st.raf = requestAnimationFrame(loop);
  }
  return {
    stop() { cancelAnimationFrame(st.raf); ro.disconnect(); io.disconnect(); window.removeEventListener("pointermove", onMove); },
  };
}
