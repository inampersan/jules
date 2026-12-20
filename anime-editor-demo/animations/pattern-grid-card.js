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
const WINDOW = 60;
const VIEW_W = 960;
const VIEW_H = 320;
const LEGEND_H = 26;
const PADDING = 6;
const PRICE_GUTTER = 92;
const PLOT_RIGHT = VIEW_W - PRICE_GUTTER;
// A lagging MA may stretch the candle scale by at most 1.5 candle spans.
const MA_SCALE_CAP = 1.5;

const UP = "#FFFFFF";
const DOWN = "#35598A";
const MAS = [
  { period: 20, ink: "#7DD3FC", dash: "" },
  { period: 50, ink: "#8C9BAA", dash: "5 2" },
  { period: 200, ink: "#B48CEA", dash: "1 2" },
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

const priceLabel = (value) => Math.round(value).toLocaleString("en-IN");

export function mountPatternGridCard(container) {
  container.replaceChildren();

  const candles = buildSeries();
  const start = candles.length - WINDOW;
  const visible = candles.slice(start);
  const closes = candles.map((c) => c.close);
  const averages = MAS.map((ma) => ({ ...ma, values: movingAverage(closes, ma.period) }));

  // ---- price scale: candles plus MA values, with a cap on how far a lagging
  // MA may stretch the candle scale ------------------------------------------
  const candleMin = Math.min(...visible.map((c) => c.low));
  const candleMax = Math.max(...visible.map((c) => c.high));
  const candleSpan = Math.max(1, candleMax - candleMin);
  let min = candleMin;
  let max = candleMax;
  for (const average of averages) {
    for (let i = start; i < average.values.length; i++) {
      const value = average.values[i];
      if (value == null) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  min = Math.max(min, candleMin - candleSpan * MA_SCALE_CAP);
  max = Math.min(max, candleMax + candleSpan * MA_SCALE_CAP);
  const scaleSpan = max - min;
  min -= scaleSpan * 0.05;
  max += scaleSpan * 0.05;

  const plotTop = LEGEND_H + 8;
  const plotBottom = VIEW_H - 18;
  const plotHeight = Math.max(1, plotBottom - plotTop);
  const step = (PLOT_RIGHT - PADDING) / visible.length;
  const xFor = (index) => PADDING + (index - start + 0.5) * step;
  const yFor = (price) => plotTop + (1 - (price - min) / (max - min)) * plotHeight;
  const bodyWidth = Math.max(1, Math.min(6, step * 0.55));

  const svgEl = el("svg", {
    class: "pattern-card-chart",
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    width: VIEW_W,
    height: VIEW_H,
    role: "img",
    "aria-label": "Pattern card entrance: mini candles with MA20, MA50 and MA200",
  });
  container.appendChild(svgEl);

  // ---- legend + price key --------------------------------------------------
  const legend = el("g", { class: "card-legend" });
  averages.forEach((average, i) => {
    const gx = 6 + i * 70;
    legend.appendChild(el("line", { x1: gx, x2: gx + 12, y1: 12, y2: 12, stroke: average.ink, "stroke-width": 1.5, "stroke-dasharray": average.dash }));
    const label = el("text", { class: "card-legend-label", x: gx + 16, y: 16 });
    label.textContent = `MA${average.period}`;
    legend.appendChild(label);
  });
  const key = el("text", { class: "card-key-label", x: VIEW_W - PADDING, y: 16, "text-anchor": "end" });
  key.textContent = "white = up · steel = down";
  legend.appendChild(key);
  svgEl.appendChild(legend);

  // ---- min / max price labels ---------------------------------------------
  const maxLabel = el("text", { class: "card-axis-label", x: VIEW_W - PADDING, y: plotTop + 8, "text-anchor": "end" });
  maxLabel.textContent = priceLabel(max);
  svgEl.appendChild(maxLabel);
  const minLabel = el("text", { class: "card-axis-label", x: VIEW_W - PADDING, y: plotBottom, "text-anchor": "end" });
  minLabel.textContent = priceLabel(min);
  svgEl.appendChild(minLabel);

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
      stroke: ink, "stroke-width": 1,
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
  // Points outside the capped scale are skipped, not clamped flat: the path
  // breaks and resumes where the MA re-enters the plot.
  for (const average of averages) {
    let d = "";
    let pen = false;
    for (let i = start; i < average.values.length; i++) {
      const value = average.values[i];
      if (value == null || value < min || value > max) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${xFor(i).toFixed(2)} ${yFor(value).toFixed(2)}`;
      pen = true;
    }
    svgEl.appendChild(el("path", {
      "data-card-ma": average.period,
      d,
      fill: "none",
      stroke: average.ink,
      "stroke-width": 1.5,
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
