// Standalone replica of the pattern grid card entrance: a short deterministic
// candle series with MA20/50/200, candle bodies rising on a stagger and the MA
// paths drawing their strokes. Same spirit as
// stock-screener-ui/src/components/patterns/PatternMiniChart.tsx (reference
// only, not imported). Every id is prefixed "card -".
import { animate, stagger, svg as svgApi } from "animejs";

const NS = "http://www.w3.org/2000/svg";

const el = (name, attrs = {}) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};

// Fixed seed: the same series on every load, so the editor always edits the
// same geometry.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SERIES_LENGTH = 240;
const WINDOW = 20;
const VIEW_W = 300;
const VIEW_H = 120;
const LEGEND_H = 16;
const PADDING = 2;

const UP = "#FFFFFF";
const DOWN = "#35598A";
const MAS = [
  { period: 20, ink: "#7DD3FC", dash: "" },
  { period: 50, ink: "#8C9BAA", dash: "5 2" },
  { period: 200, ink: "#C6D4E4", dash: "1 2" },
];

function buildSeries() {
  const rand = mulberry32(20241219);
  let price = 22000;
  const candles = [];
  for (let i = 0; i < SERIES_LENGTH; i++) {
    const drift = Math.sin(i / 17) * 18 + Math.cos(i / 41) * 10;
    const noise = (rand() - 0.5) * 30;
    const open = price;
    const close = open + drift + noise;
    const high = Math.max(open, close) + rand() * 12;
    const low = Math.min(open, close) - rand() * 12;
    candles.push({ open, high, low, close });
    price = close;
  }
  return candles;
}

function movingAverage(closes, period) {
  const values = [];
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= period) sum -= closes[i - period];
    values.push(i >= period - 1 ? sum / period : null);
  }
  return values;
}

export function mountPatternGridCard(container) {
  container.replaceChildren();

  const candles = buildSeries();
  const start = candles.length - WINDOW;
  const visible = candles.slice(start);
  const closes = candles.map((c) => c.close);
  const averages = MAS.map((ma) => ({ ...ma, values: movingAverage(closes, ma.period) }));

  // ---- price scale over the window candles only (MA lines may overshoot and
  // are clamped when drawn, so a lagging MA200 cannot squash the candles) ----
  const prices = [];
  for (const candle of visible) prices.push(candle.high, candle.low);
  let min = Math.min(...prices);
  let max = Math.max(...prices);
  if (max === min) max = min + 1;
  const span = max - min;
  min -= span * 0.06;
  max += span * 0.06;

  const plotTop = LEGEND_H + PADDING;
  const plotBottom = VIEW_H - PADDING;
  const plotHeight = Math.max(1, plotBottom - plotTop);
  const step = (VIEW_W - PADDING * 2) / visible.length;
  const xFor = (index) => PADDING + (index - start + 0.5) * step;
  const yFor = (price) => plotTop + (1 - (price - min) / (max - min)) * plotHeight;
  const bodyWidth = Math.max(1, Math.min(5, step * 0.55));

  const svgEl = el("svg", {
    class: "pattern-card-chart",
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    width: VIEW_W,
    height: VIEW_H,
    role: "img",
    "aria-label": "Pattern card entrance: mini candles with MA20, MA50 and MA200",
  });
  container.appendChild(svgEl);

  // ---- legend --------------------------------------------------------------
  const legend = el("g", { class: "card-legend" });
  averages.forEach((average, i) => {
    const gx = 4 + i * 64;
    legend.appendChild(el("line", { x1: gx, x2: gx + 10, y1: 6, y2: 6, stroke: average.ink, "stroke-width": 1.5, "stroke-dasharray": average.dash }));
    const label = el("text", { class: "card-legend-label", x: gx + 13, y: 9 });
    label.textContent = `MA${average.period}`;
    legend.appendChild(label);
  });
  svgEl.appendChild(legend);

  // ---- candle wicks + bodies ----------------------------------------------
  visible.forEach((candle, i) => {
    const index = start + i;
    const center = xFor(index);
    const up = candle.close >= candle.open;
    const ink = up ? UP : DOWN;
    svgEl.appendChild(el("line", {
      "data-card-candle-wick": "",
      x1: center, x2: center,
      y1: yFor(candle.high), y2: yFor(candle.low),
      stroke: ink, "stroke-width": 0.75,
    }));
    const openY = yFor(candle.open);
    const closeY = yFor(candle.close);
    svgEl.appendChild(el("rect", {
      "data-card-candle-body": "",
      x: center - bodyWidth / 2,
      y: Math.min(openY, closeY),
      width: bodyWidth,
      height: Math.max(2, Math.abs(openY - closeY)),
      fill: ink,
    }));
  });

  // ---- moving-average paths ------------------------------------------------
  for (const average of averages) {
    let d = "";
    for (let i = start; i < average.values.length; i++) {
      const value = average.values[i];
      if (value == null) continue;
      const clamped = Math.max(min, Math.min(max, value));
      d += `${d ? "L" : "M"}${xFor(i).toFixed(2)} ${yFor(clamped).toFixed(2)}`;
    }
    svgEl.appendChild(el("path", {
      "data-card-ma": average.period,
      d,
      fill: "none",
      stroke: average.ink,
      "stroke-width": 1.25,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "stroke-dasharray": average.dash || "none",
    }));
  }

  // ---- animations ----------------------------------------------------------
  animate(svgEl.querySelectorAll("[data-card-candle-body]"), {
    id: "card - candle bodies",
    scaleY: [0, 1],
    opacity: [0.35, 1],
    duration: 420,
    delay: stagger(6),
    ease: "out(3)",
  });

  animate(svgEl.querySelectorAll("[data-card-candle-wick]"), {
    id: "card - candle wicks",
    opacity: [0, 1],
    duration: 260,
    delay: stagger(6),
    ease: "out(2)",
  });

  const drawables = svgApi.createDrawable(svgEl.querySelectorAll("[data-card-ma]"));
  animate(drawables, {
    id: "card - ma lines",
    draw: ["0 0", "0 1"],
    duration: 640,
    delay: stagger(90, { start: 180 }),
    ease: "inOutSine",
    onComplete: () => {
      for (const path of svgEl.querySelectorAll("[data-card-ma]")) {
        const average = averages.find((a) => String(a.period) === path.getAttribute("data-card-ma"));
        path.style.strokeDasharray = "";
        path.style.strokeDashoffset = "";
        path.setAttribute("stroke-dasharray", average?.dash || "none");
      }
    },
  });
}
