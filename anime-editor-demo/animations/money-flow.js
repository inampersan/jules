// Money flow, mirroring the app's MarketFlowView: one horizontal bar per
// sector group, four modes (Net / Inflow / Outflow / Gross), the app's VIZ inks
// (up green, down red, muted grey), a centred signed axis in Net mode and a
// single-sided magnitude axis otherwise. Values are the proxy-tweened part; the
// app itself uses ECharts' native update animation with the same timing.
//
// App constants: UPDATE_TWEEN_MS = 300 (cubicOut), COALESCE_WINDOW_MS = 300,
// FLOW_AXIS_PAD = 1.25. The tween duration stays a literal 300 in animate() so
// the editor can save it; the window constant drives the gate timer.
import { animate } from "animejs";

const NS = "http://www.w3.org/2000/svg";

const el = (name, attrs = {}) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};

// ---- geometry --------------------------------------------------------------
// A wide label gutter keeps sector names clear of the bars, and a reserved
// value column on the right keeps values clear of both.
const W = 640;
const H = 300;
const PLOT_L = 190;
const PLOT_R = 548;
const VALUE_X = W - 8;
const ROW_TOP = 46;
const ROW_PITCH = 26;
const BAR_H = 12;
const AXIS_Y = ROW_TOP + 8 * ROW_PITCH + 8; // 262: below every sector row

const truncate = (text, limit = 24) => (text.length > limit ? `${text.slice(0, limit - 1)}…` : text);

// ---- inks, same tokens as the app (VIZ_UP / VIZ_DOWN / VIZ_MUTED / VIZ_TEXT / VIZ_GRID)
const UP = "#26A269";
const DOWN = "#D9485F";
const MUTED = "#9AA4B2";
const TEXT = "#EAECEF";
const GRID = "#2A303B";

const MODES = [
  { id: "net", label: "Net" },
  { id: "inflow", label: "Inflow" },
  { id: "outflow", label: "Outflow" },
  { id: "gross", label: "Gross" },
];

// Sector legs in Rs crore: advancers' turnover and decliners' turnover (the
// app's `positive` / `negative` legs). signedTurnover = positive - negative.
const SECTORS = [
  { id: "Technology Services", positive: 61.4, negative: 22.8 },
  { id: "Finance", positive: 34.1, negative: 45.6 },
  { id: "Communications", positive: 28.7, negative: 19.2 },
  { id: "Producer Manufacturing", positive: 16.5, negative: 21.9 },
  { id: "Electronic Technology", positive: 14.2, negative: 9.6 },
  { id: "Health Technology", positive: 9.8, negative: 12.4 },
  { id: "Consumer Non-Durables", positive: 7.1, negative: 5.3 },
  { id: "Energy Minerals", positive: 4.6, negative: 6.9 },
];

const UPDATE_TWEEN_MS = 300;
const COALESCE_WINDOW_MS = UPDATE_TWEEN_MS;
const FLOW_AXIS_PAD = 1.25;

const modeValue = (mode, sector) => {
  if (mode === "net") return sector.positive - sector.negative;
  if (mode === "inflow") return sector.positive;
  if (mode === "outflow") return sector.negative;
  return sector.positive + sector.negative;
};
const modeInk = (mode, value) => {
  if (mode === "inflow") return UP;
  if (mode === "outflow") return DOWN;
  if (mode === "gross") return MUTED;
  return value >= 0 ? UP : DOWN;
};
const fmtCr = (value, signed) => {
  const abs = Math.abs(value).toFixed(1);
  if (!signed) return `\u20b9${abs} Cr`;
  return `${value < 0 ? "-" : "+"}\u20b9${abs} Cr`;
};

export function mountMoneyFlow(container) {
  container.replaceChildren();

  const figure = document.createElement("figure");
  figure.className = "money-flow";
  figure.dataset.animation = "money-flow";
  figure.dataset.updateTweenMs = String(UPDATE_TWEEN_MS);
  figure.dataset.coalesceWindowMs = String(COALESCE_WINDOW_MS);

  const svgEl = el("svg", {
    class: "money-flow-chart",
    viewBox: `0 0 ${W} ${H}`,
    width: W,
    height: H,
    role: "img",
    "aria-label": "Money flow by sector: net, inflow, outflow or gross turnover",
  });

  // ---- static chrome --------------------------------------------------------
  const axisG = el("g", { class: "mf-axis" });
  axisG.appendChild(el("line", { x1: PLOT_L, x2: PLOT_R, y1: AXIS_Y, y2: AXIS_Y, stroke: GRID, "stroke-width": 1 }));
  svgEl.appendChild(axisG);

  const zeroLine = el("line", { x1: PLOT_L, x2: PLOT_L, y1: ROW_TOP - 18, y2: AXIS_Y, stroke: GRID, "stroke-width": 1, "stroke-dasharray": "2 4" });
  svgEl.appendChild(zeroLine);

  // ---- up / down key -------------------------------------------------------
  const keyG = el("g", { class: "mf-key" });
  keyG.appendChild(el("rect", { x: 8, y: 8, width: 8, height: 8, rx: 2, fill: UP }));
  const upKey = el("text", { class: "mf-key-label", x: 20, y: 16 });
  upKey.textContent = "up";
  keyG.appendChild(upKey);
  keyG.appendChild(el("rect", { x: 62, y: 8, width: 8, height: 8, rx: 2, fill: DOWN }));
  const downKey = el("text", { class: "mf-key-label", x: 74, y: 16 });
  downKey.textContent = "down";
  keyG.appendChild(downKey);
  svgEl.appendChild(keyG);

  const axisLabels = [0, 1, 2].map((i) => {
    const t = el("text", { class: "mf-axis-label", y: AXIS_Y + 16, "text-anchor": i === 0 ? "start" : i === 2 ? "end" : "middle" });
    axisG.appendChild(t);
    return t;
  });

  // ---- one row per sector, keyed by stable datum id -------------------------
  const rowParts = new Map();
  const rowsG = el("g", { class: "mf-rows" });
  SECTORS.forEach((sector, i) => {
    const group = el("g", { "data-datum-id": sector.id, transform: `translate(0 ${ROW_TOP + i * ROW_PITCH})` });
    const label = el("text", { class: "mf-label", x: 8, y: BAR_H - 1 });
    label.textContent = truncate(sector.id);
    const bar = el("rect", { class: "mf-fill", x: PLOT_L, y: 0, width: 0, height: BAR_H, rx: 3 });
    bar.dataset.value = "0.0";
    const value = el("text", { class: "mf-value", y: BAR_H - 1 });
    value.textContent = "";
    group.append(label, bar, value);
    rowsG.appendChild(group);
    rowParts.set(sector.id, { group, bar, value });
  });
  svgEl.appendChild(rowsG);
  figure.appendChild(svgEl);

  // ---- controls -------------------------------------------------------------
  const controls = document.createElement("div");
  controls.className = "mf-controls";
  const modeButtons = MODES.map((mode) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mf-mode";
    b.dataset.mode = mode.id;
    b.textContent = mode.label;
    b.setAttribute("aria-pressed", "false");
    controls.appendChild(b);
    return b;
  });
  const nextButton = document.createElement("button");
  nextButton.type = "button";
  nextButton.className = "mf-next";
  nextButton.textContent = "Next values";
  controls.appendChild(nextButton);
  figure.appendChild(controls);
  container.appendChild(figure);

  // ---- reduced motion: live matchMedia listener ----------------------------
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  const syncReducedMotion = () => {
    figure.dataset.reducedMotion = String(reducedMotion);
  };
  syncReducedMotion();
  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    syncReducedMotion();
  });

  // ---- drawn state ----------------------------------------------------------
  let mode = "net";
  let order = SECTORS.map((s) => s.id);
  const current = new Map(SECTORS.map((s) => [s.id, 0]));
  let axisExtent = 1;

  function paint() {
    const signed = mode === "net";
    const zeroX = signed ? (PLOT_L + PLOT_R) / 2 : PLOT_L;
    const span = PLOT_R - zeroX;
    for (const id of order) {
      const part = rowParts.get(id);
      const value = current.get(id);
      const px = zeroX + (value / axisExtent) * span;
      const x = Math.min(zeroX, px);
      const width = Math.abs(px - zeroX);
      part.bar.setAttribute("x", x.toFixed(2));
      part.bar.setAttribute("width", Math.max(0, width).toFixed(2));
      part.bar.setAttribute("fill", modeInk(mode, value));
      part.bar.dataset.value = value.toFixed(2);
      // Reserved value column: the value never collides with the label or bar.
      part.value.setAttribute("x", VALUE_X);
      part.value.setAttribute("text-anchor", "end");
      part.value.textContent = fmtCr(value, signed);
    }
    zeroLine.setAttribute("x1", zeroX);
    zeroLine.setAttribute("x2", zeroX);
    const labels = signed
      ? [fmtCr(-axisExtent, true), "\u20b90", fmtCr(axisExtent, true)]
      : ["\u20b90", fmtCr(axisExtent / 2, false), fmtCr(axisExtent, false)];
    axisLabels[0].setAttribute("x", signed ? zeroX - span : PLOT_L);
    axisLabels[1].setAttribute("x", signed ? zeroX : PLOT_L + span / 2);
    axisLabels[2].setAttribute("x", PLOT_R);
    axisLabels.forEach((t, i) => {
      t.textContent = labels[i];
    });
  }

  // ---- proxy objects: the animated value draws on every assignment ---------
  let barsProgress = 0;
  let barsFrom = new Map();
  let barsTo = new Map();

  const barsProxy = {
    get progress() {
      return barsProgress;
    },
    set progress(progress) {
      barsProgress = progress;
      for (const [id, to] of barsTo) {
        const from = barsFrom.get(id) ?? to;
        // Land exactly on the target at the end, not on a rounded lerp.
        current.set(id, progress >= 1 ? to : from + (to - from) * progress);
      }
      paint();
    },
  };

  let axisProgress = 0;
  let axisFrom = 1;
  let axisTo = 1;

  const axisProxy = {
    get extent() {
      return axisProgress;
    },
    set extent(progress) {
      axisProgress = progress;
      axisExtent = progress >= 1 ? axisTo : axisFrom + (axisTo - axisFrom) * progress;
      paint();
    },
  };

  let barsAnimation;
  let axisAnimation;
  let barsRuns = 0;
  let axisRuns = 0;
  let gateTimer = 0;
  let pending = null;

  function apply(nextMode) {
    mode = nextMode;
    figure.dataset.mode = mode;
    modeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));

    const values = SECTORS.map((s) => modeValue(mode, s));
    const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
    axisFrom = axisExtent;
    axisTo = maxAbs * FLOW_AXIS_PAD;
    barsFrom = new Map(SECTORS.map((s) => [s.id, current.get(s.id)]));
    barsTo = new Map(SECTORS.map((s, i) => [s.id, values[i]]));
    order = SECTORS.map((s, i) => ({ id: s.id, v: Math.abs(values[i]) }))
      .sort((a, b) => b.v - a.v)
      .map((r) => r.id);
    order.forEach((id, i) => {
      rowParts.get(id).group.setAttribute("transform", `translate(0 ${ROW_TOP + i * ROW_PITCH})`);
    });

    barsAnimation?.cancel();
    axisAnimation?.cancel();
    barsProgress = 0;
    axisProgress = 0;

    barsAnimation = animate(barsProxy, {
      id: "money flow bars",
      progress: { from: 0, to: 1 },
      duration: 300, // UPDATE_TWEEN_MS, cubicOut
      ease: "out(3)",
    });
    axisAnimation = animate(axisProxy, {
      id: "money flow axis",
      extent: { from: 0, to: 1 },
      duration: 300,
      ease: "out(3)",
    });

    // Reduced motion: keep the call (and its editor row) but play it at once.
    if (reducedMotion) {
      barsAnimation.stretch(0);
      axisAnimation.stretch(0);
    }

    barsRuns += 1;
    axisRuns += 1;
    figure.dataset.barsRuns = String(barsRuns);
    figure.dataset.axisRuns = String(axisRuns);
  }

  // ---- leading-edge coalescing gate ----------------------------------------
  // First update: tween now, open one 300ms window. Updates inside the window
  // only replace the newest target. When the window closes, one trailing tween
  // runs to that newest target.
  function request(modeId) {
    figure.dataset.requestedMode = modeId;
    if (gateTimer) {
      pending = modeId;
      figure.dataset.pendingMode = modeId;
      return;
    }
    apply(modeId);
    figure.dataset.gate = "open";
    gateTimer = window.setTimeout(() => {
      gateTimer = 0;
      figure.dataset.gate = "closed";
      if (pending == null) return;
      const queued = pending;
      pending = null;
      figure.dataset.pendingMode = "";
      apply(queued);
    }, COALESCE_WINDOW_MS);
  }

  // ---- interactions ---------------------------------------------------------
  modeButtons.forEach((b) => {
    b.addEventListener("click", () => request(b.dataset.mode));
  });

  const NEXT_SETS = [
    { flip: [0, 1, 3, 6], scale: 1.35 },
    { flip: [2, 4, 5], scale: 0.8 },
    { flip: [1, 7], scale: 1.1 },
  ];
  let nextIndex = 0;
  nextButton.addEventListener("click", () => {
    const set = NEXT_SETS[nextIndex % NEXT_SETS.length];
    nextIndex += 1;
    SECTORS.forEach((s, i) => {
      if (set.flip.includes(i)) {
        const p = s.positive;
        s.positive = Math.round(s.negative * set.scale * 10) / 10;
        s.negative = Math.round(p * 10) / 10;
      } else {
        s.positive = Math.round(s.positive * set.scale * 10) / 10;
        s.negative = Math.round(s.negative * 10) / 10;
      }
    });
    request(mode);
  });

  request("net");
}
