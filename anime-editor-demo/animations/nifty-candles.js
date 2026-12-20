// NIFTY daily candles with MA20/50/200 and a pulsing last-price marker.
// Data stays in ../nifty-data.js; every animation keeps the id it had in
// animation.js so the editor can still find and save it.
import { animate, stagger } from "animejs";
import { NIFTY_BARS } from "../nifty-data.js";

const NS = "http://www.w3.org/2000/svg";

const el = (name, attrs = {}) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};

export function mountNiftyCandles(container) {
  container.replaceChildren();

  const svg = el("svg", {
    class: "nifty-chart",
    viewBox: "0 0 720 420",
    width: 720,
    height: 420,
    role: "img",
    "aria-label": "Animated NIFTY candlestick chart with moving averages",
  });
  container.appendChild(svg);

  // ---- geometry -----------------------------------------------------------
  const LEFT = 16, RIGHT = 648, TOP = 30, BOTTOM = 300;
  const DISPLAY = 130;
  const all = NIFTY_BARS;
  const offset = Math.max(0, all.length - DISPLAY);
  const bars = all.slice(offset);
  const N = bars.length;

  const hi = Math.max(...bars.map((b) => b.high));
  const lo = Math.min(...bars.map((b) => b.low));
  const pad = (hi - lo) * 0.08;
  const y = (p) => BOTTOM - ((p - lo + pad) / (hi - lo + pad * 2)) * (BOTTOM - TOP);
  const step = (RIGHT - LEFT) / N;
  const x = (i) => LEFT + step * (i + 0.5);

  const UP = "#FFFFFF";
  const DOWN = "#35598A";

  // ---- moving averages over the FULL series, drawn on the visible window ---
  const closes = all.map((b) => b.close);
  const maOf = (period) => closes.map((_, i) => {
    if (i < period - 1) return null;
    let sum = 0;
    for (let k = i - period + 1; k <= i; k++) sum += closes[k];
    return sum / period;
  });
  const MAS = [
    { period: 20, ink: "#7DD3FC", dash: "", id: "ma 20 line" },
    { period: 50, ink: "#8C9BAA", dash: "5 3", id: "ma 50 line" },
    { period: 200, ink: "#B48CEA", dash: "1 3", id: "ma 200 line" },
  ].map((m) => ({ ...m, values: maOf(m.period) }));

  // IST date label for a UTC stamp. en-US keeps September as "Sep", not "Sept".
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" });

  // ---- grid + price axis ---------------------------------------------------
  const gridG = el("g", { class: "grid" });
  for (let k = 0; k <= 4; k++) {
    const p = lo + ((hi - lo) / 4) * k;
    const yy = y(p);
    gridG.appendChild(el("line", { class: "grid-line", x1: LEFT, x2: RIGHT, y1: yy, y2: yy }));
    const label = el("text", { class: "axis-label", x: RIGHT + 8, y: yy + 3 });
    label.textContent = Math.round(p).toLocaleString("en-IN");
    gridG.appendChild(label);
  }
  for (let i = 0; i < N; i += 20) {
    const label = el("text", { class: "axis-label", x: x(i), y: BOTTOM + 32, "text-anchor": "middle" });
    label.textContent = dayLabel.format(new Date(bars[i].t));
    gridG.appendChild(label);
  }
  svg.appendChild(gridG);

  // ---- candles -------------------------------------------------------------
  const candleG = el("g", { class: "candles" });
  bars.forEach((b, i) => {
    const g = el("g", { class: "candle" });
    const up = b.close >= b.open;
    const ink = up ? UP : DOWN;
    g.appendChild(el("line", { x1: x(i), x2: x(i), y1: y(b.high), y2: y(b.low), stroke: ink, "stroke-width": 1 }));
    const top = y(Math.max(b.open, b.close));
    const bottom = y(Math.min(b.open, b.close));
    g.appendChild(el("rect", { x: x(i) - 1.6, y: top, width: 3.2, height: Math.max(1.2, bottom - top), fill: ink }));
    candleG.appendChild(g);
  });
  svg.appendChild(candleG);

  // ---- moving-average lines ------------------------------------------------
  for (const ma of MAS) {
    let d = "";
    ma.values.forEach((v, i) => {
      if (i < offset || v == null) return;
      d += `${d ? "L" : "M"} ${x(i - offset).toFixed(1)} ${y(v).toFixed(1)} `;
    });
    const path = el("path", { class: "ma-line", d, fill: "none", stroke: ma.ink, "stroke-width": 1.5, pathLength: 1, "data-period": ma.period });
    // The draw-in needs a single full-length dash; the CSS no longer sets it,
    // so it lives inline until onComplete swaps in the final dash pattern.
    path.style.strokeDasharray = "1";
    path.style.strokeDashoffset = "1";
    svg.appendChild(path);
  }

  // ---- legend --------------------------------------------------------------
  const legend = el("g", { class: "legend" });
  MAS.forEach((ma, i) => {
    const gx = LEFT + i * 92;
    legend.appendChild(el("line", { x1: gx, x2: gx + 18, y1: 14, y2: 14, stroke: ma.ink, "stroke-width": 1.5, "stroke-dasharray": ma.dash }));
    const t = el("text", { class: "legend-label", x: gx + 24, y: 18 });
    t.textContent = `MA${ma.period}`;
    legend.appendChild(t);
  });
  const key = el("text", { class: "legend-label", x: RIGHT, y: 18, "text-anchor": "end" });
  key.textContent = "white = up · steel = down";
  legend.appendChild(key);
  svg.appendChild(legend);

  // ---- last price ----------------------------------------------------------
  const lastY = y(bars[N - 1].close);
  svg.appendChild(el("circle", { class: "price-dot", cx: RIGHT, cy: lastY, r: 3, fill: "#7DD3FC" }));
  const lastLabel = el("text", { class: "axis-label", x: RIGHT + 8, y: lastY + 3, fill: "#7DD3FC" });
  lastLabel.textContent = Math.round(bars[N - 1].close).toLocaleString("en-IN");
  svg.appendChild(lastLabel);

  // ---- animations (each has an id so the editor lists it) ------------------
  animate(svg.querySelectorAll(".grid-line"), {
    id: "grid lines",
    scaleX: [0, 1],
    opacity: [0, 1],
    duration: 700,
    delay: stagger(60),
    ease: "outExpo",
  });

  animate(svg.querySelectorAll(".axis-label"), {
    id: "axis labels",
    opacity: [0, 1],
    duration: 500,
    delay: stagger(25, { start: 250 }),
    ease: "outQuad",
  });

  animate(svg.querySelectorAll(".legend-label"), {
    id: "legend labels",
    opacity: [0, 1],
    duration: 500,
    delay: stagger(80, { start: 300 }),
  });

  animate(svg.querySelectorAll(".candle"), {
    id: "candles rise",
    scaleY: [0, 1],
    opacity: [0, 1],
    duration: 750,
    delay: stagger(14),
    ease: "outExpo",
  });

  for (const ma of MAS) {
    animate(svg.querySelectorAll(`.ma-line[data-period="${ma.period}"]`), {
      id: ma.id,
      strokeDashoffset: [1, 0],
      duration: 1400,
      delay: 500 + MAS.indexOf(ma) * 250,
      ease: "inOutSine",
      onComplete: () => {
        const path = svg.querySelector(`.ma-line[data-period="${ma.period}"]`);
        if (path) {
          // pathLength normalised the draw; drop it so the dash pattern is in
          // real path units, then apply the final pattern inline.
          path.removeAttribute("pathLength");
          path.style.strokeDasharray = ma.dash || "none";
          path.style.strokeDashoffset = "0";
        }
      },
    });
  }

  animate(svg.querySelector(".price-dot"), {
    id: "last price pulse",
    scale: [1, 2.2],
    opacity: [0.9, 0],
    duration: 1800,
    loop: true,
    ease: "outQuad",
  });
}
